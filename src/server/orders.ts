import { z } from "zod";
import { addDays, fromDbDate, istToday, isDateString, salesDateFor, toDbDate } from "@/lib/dates";
import { getDb } from "./db";
import { lockClose, lockOrder } from "./locks";
import type { CurrentUser } from "./session";

export type EditorUnit = { id: string; name: string; factor: number };
export type EditorItem = { id: string; name: string; localNames: string[]; category: string; photoUrl: string | null; units: EditorUnit[] };
export type EditorLine = { itemId: string; unitId: string; quantity: number };
export type OrderView = {
  shopId: string;
  shopName: string;
  forDate: string;
  items: EditorItem[];
  lines: EditorLine[];
  lastLines: EditorLine[];
  /** Delivery date of the order that `lastLines` comes from. */
  lastForDate: string | null;
  note: string;
  cashRupees: number | null;
  sentAt: string | null;
  updatedAt: string | null;
  locked: boolean;
};

const photoUrl = (item: { id: string; photoType: string | null; photoVersion: number }) => (item.photoType ? `/api/items/${item.id}/photo?v=${item.photoVersion}` : null);

/** Everything the order screen needs for one shop and one delivery date. */
export async function getOrderView(shopId: string, forDate: string): Promise<OrderView | null> {
  const db = getDb();
  const [shop, items, order, lastOrder, close, usage] = await Promise.all([
    db.shop.findUnique({ where: { id: shopId }, select: { id: true, name: true } }),
    db.item.findMany({ where: { active: true }, select: { id: true, name: true, localNames: true, category: true, photoType: true, photoVersion: true, sortOrder: true, units: { select: { id: true, name: true, factor: true }, orderBy: { factor: "asc" } } } }),
    db.order.findUnique({ where: { shopId_forDate: { shopId, forDate: toDbDate(forDate) } }, include: { lines: true } }),
    db.order.findFirst({ where: { shopId, forDate: { lt: toDbDate(forDate) } }, orderBy: { forDate: "desc" }, include: { lines: true } }),
    db.dailyClose.findUnique({ where: { shopId_salesDate: { shopId, salesDate: toDbDate(salesDateFor(forDate)) } } }),
    // Items that this shop orders most often come first on the screen.
    db.orderLine.groupBy({ by: ["itemId"], where: { order: { shopId, forDate: { gte: toDbDate(addDays(forDate, -30)) } } }, _count: { itemId: true } }),
  ]);
  if (!shop) return null;
  const uses = new Map(usage.map((row) => [row.itemId, row._count.itemId]));
  items.sort((a, b) => (uses.get(b.id) ?? 0) - (uses.get(a.id) ?? 0) || a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
  const toLines = (lines: { itemId: string; unitId: string; quantity: number }[]) => lines.map(({ itemId, unitId, quantity }) => ({ itemId, unitId, quantity }));
  return {
    shopId: shop.id,
    shopName: shop.name,
    forDate,
    items: items.map((item) => ({ id: item.id, name: item.name, localNames: item.localNames, category: item.category, photoUrl: photoUrl(item), units: item.units })),
    lines: toLines(order?.lines ?? []),
    lastLines: toLines(lastOrder?.lines ?? []),
    lastForDate: lastOrder ? fromDbDate(lastOrder.forDate) : null,
    note: order?.note ?? "",
    cashRupees: close?.workerCashPaise == null ? null : close.workerCashPaise / 100,
    sentAt: order?.sentAt.toISOString() ?? null,
    updatedAt: order?.updatedAt.toISOString() ?? null,
    locked: Boolean(order?.lockedAt),
  };
}

export const orderInput = z.object({
  shopId: z.string().min(1),
  forDate: z.string().refine(isDateString, "Bad date"),
  note: z.string().max(500).default(""),
  cashRupees: z.number().int().min(0).max(10_000_000).nullable(),
  lines: z.array(z.object({ itemId: z.string().min(1), unitId: z.string().min(1), quantity: z.number().int().min(1).max(9999) })).max(500),
});
export type OrderInput = z.infer<typeof orderInput>;

export class OrderError extends Error {
  constructor(public code: "forbidden" | "locked" | "bad_date" | "bad_line" | "empty" | "delivered", message: string) {
    super(message);
  }
}

/**
 * Saves the whole order of one shop for one date. A second send replaces the first, so a phone that
 * sends the same queued order two times does no harm.
 */
export async function saveOrder(user: CurrentUser, input: OrderInput, now = new Date()) {
  if (user.role === "WORKER" && input.shopId !== user.shopId) throw new OrderError("forbidden", "A worker can order only for their own shop.");
  if (user.role === "WORKER") {
    // A phone can keep an order for some hours without network. Do not accept very old or far-future dates.
    const today = istToday(now);
    if (input.forDate < addDays(today, -1) || input.forDate > addDays(today, 2)) throw new OrderError("bad_date", "This delivery date is not open.");
  }
  if (input.lines.length === 0 && input.cashRupees == null) throw new OrderError("empty", "The order has no items.");

  const db = getDb();
  const units = await db.itemUnit.findMany({ where: { id: { in: input.lines.map((line) => line.unitId) } }, select: { id: true, itemId: true, factor: true } });
  const unitById = new Map(units.map((unit) => [unit.id, unit]));
  const merged = new Map<string, { itemId: string; unitId: string; quantity: number; baseQuantity: number }>();
  for (const line of input.lines) {
    const unit = unitById.get(line.unitId);
    if (!unit || unit.itemId !== line.itemId) throw new OrderError("bad_line", "An item or unit does not exist any more. Open the order again.");
    const key = `${line.itemId}:${line.unitId}`;
    const existing = merged.get(key);
    const quantity = (existing?.quantity ?? 0) + line.quantity;
    merged.set(key, { itemId: line.itemId, unitId: line.unitId, quantity, baseQuantity: quantity * unit.factor });
  }

  const forDate = toDbDate(input.forDate);
  const salesDate = toDbDate(salesDateFor(input.forDate));
  const cashPaise = input.cashRupees == null ? null : input.cashRupees * 100;

  return db.$transaction(async (tx) => {
    // One lock for each delivery day, also taken by "Start packing". A first order (with no row
    // to lock yet) and packing cannot pass each other.
    await lockDay(tx, input.forDate);
    // Packing is for the whole day. A shop that did not send before packing started must call the godown.
    const packing = (await tx.order.count({ where: { forDate, lockedAt: { not: null } } })) > 0;
    if (packing && user.role === "WORKER") throw new OrderError("locked", "Packing has started.");
    const saved = await tx.order.findUnique({ where: { shopId_forDate: { shopId: input.shopId, forDate } }, select: { id: true } });
    // The lock of this order, also taken by packing and delivery: an edit cannot pass a delivery.
    if (saved) await lockOrder(tx, saved.id);
    const delivered = await tx.order.count({ where: { shopId: input.shopId, forDate, deliveredAt: { not: null } } });
    if (delivered > 0) throw new OrderError("delivered", "The order is delivered.");

    const order = await tx.order.upsert({
      where: { shopId_forDate: { shopId: input.shopId, forDate } },
      create: { shopId: input.shopId, forDate, note: input.note.trim(), sentById: user.id },
      update: { note: input.note.trim(), ...(user.role === "WORKER" ? { sentById: user.id, sentAt: now } : {}) },
    });
    // Keep the IDs of lines that stay, so packing progress is not lost. A changed quantity must be packed again.
    const current = await tx.orderLine.findMany({ where: { orderId: order.id } });
    const byKey = new Map(current.map((line) => [`${line.itemId}:${line.unitId}`, line]));
    for (const [key, line] of merged) {
      const old = byKey.get(key);
      if (!old) await tx.orderLine.create({ data: { ...line, orderId: order.id } });
      else if (old.quantity !== line.quantity) await tx.orderLine.update({ where: { id: old.id }, data: { quantity: line.quantity, baseQuantity: line.baseQuantity, packedQuantity: null, packedVersion: { increment: 1 } } });
    }
    const removed = current.filter((line) => !merged.has(`${line.itemId}:${line.unitId}`));
    if (removed.length) await tx.orderLine.deleteMany({ where: { id: { in: removed.map((line) => line.id) } } });

    await lockClose(tx, input.shopId, salesDateFor(input.forDate));
    const close = await tx.dailyClose.findUnique({ where: { shopId_salesDate: { shopId: input.shopId, salesDate } } });
    const oldCash = close?.workerCashPaise ?? null;
    if (oldCash !== cashPaise) {
      const saved = await tx.dailyClose.upsert({
        where: { shopId_salesDate: { shopId: input.shopId, salesDate } },
        create: { shopId: input.shopId, salesDate, workerCashPaise: cashPaise, workerCashAt: now },
        update: { workerCashPaise: cashPaise, workerCashAt: now },
      });
      await tx.auditLog.create({ data: { userId: user.id, entity: "DailyClose", entityId: saved.id, field: "workerCashPaise", oldValue: oldCash?.toString() ?? null, newValue: cashPaise?.toString() ?? null } });
    }
    return { id: order.id, sentAt: order.sentAt.toISOString(), forDate: fromDbDate(order.forDate) };
  });
}

type Tx = Parameters<Parameters<ReturnType<typeof getDb>["$transaction"]>[0]>[0];

/** A transaction lock for one delivery day. It ends with the transaction. */
const lockDay = (tx: Tx, forDate: string) => tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`order-day:${forDate}`}))`;

export async function setOrdersLocked(forDate: string, locked: boolean) {
  await getDb().$transaction(async (tx) => {
    await lockDay(tx, forDate);
    await tx.order.updateMany({ where: { forDate: toDbDate(forDate) }, data: { lockedAt: locked ? new Date() : null } });
  });
}
