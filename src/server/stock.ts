import { z } from "zod";
import { isDateString, toDbDate } from "@/lib/dates";
import { getDb } from "./db";
import type { CurrentUser } from "./session";

/** Stock of each item in base units: the sum of its moves. */
export async function stockLevels(itemIds?: string[]) {
  const rows = await getDb().stockMove.groupBy({ by: ["itemId"], where: itemIds ? { itemId: { in: itemIds } } : undefined, _sum: { baseQuantity: true } });
  return new Map(rows.map((row) => [row.itemId, row._sum.baseQuantity ?? 0]));
}

export class StockError extends Error {}

export const purchaseInput = z.object({
  supplierName: z.string().trim().min(1, "Write the supplier name.").max(80),
  billDate: z.string().refine(isDateString, "Bad date"),
  note: z.string().max(500).default(""),
  paidPaise: z.number().int().min(0),
  accountId: z.string().nullable(),
  lines: z
    .array(z.object({ itemId: z.string().min(1), unitId: z.string().min(1), quantity: z.number().int().min(1).max(99999), unitPricePaise: z.number().int().min(0).max(1_000_000_000) }))
    .min(1, "Add at least one item."),
});
export type PurchaseInput = z.infer<typeof purchaseInput>;

/**
 * Saves a bill: the stock goes up, each item gets its new cost, and the amount paid now
 * leaves the chosen account. The rest stays due to the supplier.
 */
export async function savePurchase(user: CurrentUser, input: PurchaseInput, photo?: { data: Uint8Array<ArrayBuffer>; type: string }) {
  const db = getDb();
  const units = await db.itemUnit.findMany({ where: { id: { in: input.lines.map((line) => line.unitId) } }, select: { id: true, itemId: true, factor: true } });
  const unitById = new Map(units.map((unit) => [unit.id, unit]));
  const lines = input.lines.map((line) => {
    const unit = unitById.get(line.unitId);
    if (!unit || unit.itemId !== line.itemId) throw new StockError("An item or unit does not exist any more. Open the page again.");
    return { ...line, baseQuantity: line.quantity * unit.factor, totalPaise: line.quantity * line.unitPricePaise };
  });
  const totalPaise = lines.reduce((sum, line) => sum + line.totalPaise, 0);
  if (input.paidPaise > totalPaise) throw new StockError("The amount paid is more than the bill.");
  if (input.paidPaise > 0 && !input.accountId) throw new StockError("Select the account that paid.");

  return db.$transaction(async (tx) => {
    const supplier = await tx.supplier.upsert({ where: { name: input.supplierName }, create: { name: input.supplierName }, update: {} });
    const purchase = await tx.purchase.create({
      data: {
        supplierId: supplier.id,
        billDate: toDbDate(input.billDate),
        totalPaise,
        paidPaise: input.paidPaise,
        note: input.note.trim(),
        createdById: user.id,
        photo: photo?.data,
        photoType: photo?.type,
        lines: { create: lines.map(({ itemId, unitId, quantity, baseQuantity, unitPricePaise, totalPaise: lineTotal }) => ({ itemId, unitId, quantity, baseQuantity, unitPricePaise, totalPaise: lineTotal })) },
      },
    });
    await tx.stockMove.createMany({ data: lines.map((line) => ({ itemId: line.itemId, kind: "PURCHASE" as const, baseQuantity: line.baseQuantity, purchaseId: purchase.id, createdById: user.id })) });
    for (const line of lines) {
      await tx.item.update({ where: { id: line.itemId }, data: { costPaise: Math.round(line.totalPaise / line.baseQuantity) } });
    }
    if (input.paidPaise > 0 && input.accountId) {
      await tx.moneyEntry.create({
        data: { date: toDbDate(input.billDate), accountId: input.accountId, amountPaise: -input.paidPaise, kind: "SUPPLIER_PAYMENT", category: supplier.name, note: input.note.trim(), purchaseId: purchase.id, createdById: user.id },
      });
    }
    return { id: purchase.id, totalPaise };
  });
}

/**
 * The bag of one shop left the godown: its goods leave godown stock. A second tap does nothing,
 * because only one request can change `deliveredAt` from empty to set.
 */
export async function deliverOrder(user: CurrentUser, orderId: string) {
  await getDb().$transaction(async (tx) => {
    const now = new Date();
    const changed = await tx.order.updateMany({ where: { id: orderId, deliveredAt: null }, data: { deliveredAt: now } });
    if (changed.count === 0) return;
    await tx.order.updateMany({ where: { id: orderId, lockedAt: null }, data: { lockedAt: now } });
    const lines = await tx.orderLine.findMany({ where: { orderId }, select: { itemId: true, baseQuantity: true } });
    if (lines.length) await tx.stockMove.createMany({ data: lines.map((line) => ({ itemId: line.itemId, kind: "DELIVERY" as const, baseQuantity: -line.baseQuantity, orderId, createdById: user.id })) });
  });
}

/** Takes back a delivery marked by mistake. The stock history keeps both moves. */
export async function undoDelivery(user: CurrentUser, orderId: string) {
  await getDb().$transaction(async (tx) => {
    const changed = await tx.order.updateMany({ where: { id: orderId, deliveredAt: { not: null } }, data: { deliveredAt: null } });
    if (changed.count === 0) return;
    const moves = await tx.stockMove.groupBy({ by: ["itemId"], where: { orderId, kind: "DELIVERY" }, _sum: { baseQuantity: true } });
    const back = moves.filter((move) => (move._sum.baseQuantity ?? 0) !== 0);
    if (back.length) await tx.stockMove.createMany({ data: back.map((move) => ({ itemId: move.itemId, kind: "DELIVERY" as const, baseQuantity: -(move._sum.baseQuantity ?? 0), orderId, createdById: user.id })) });
  });
}

export const countInput = z.array(z.object({ itemId: z.string().min(1), countedBase: z.number().int().min(0).max(10_000_000) })).min(1).max(1000);

/** Saves a stock count. Only items whose count differs from the expected stock get a move. */
export async function saveCount(user: CurrentUser, lines: z.infer<typeof countInput>) {
  return getDb().$transaction(async (tx) => {
    const sums = await tx.stockMove.groupBy({ by: ["itemId"], where: { itemId: { in: lines.map((line) => line.itemId) } }, _sum: { baseQuantity: true } });
    const expected = new Map(sums.map((row) => [row.itemId, row._sum.baseQuantity ?? 0]));
    const count = await tx.stockCount.create({ data: { createdById: user.id } });
    const changes = lines
      .map((line) => ({ ...line, expectedBase: expected.get(line.itemId) ?? 0 }))
      .filter((line) => line.countedBase !== line.expectedBase);
    if (changes.length) {
      await tx.stockMove.createMany({
        data: changes.map((line) => ({ itemId: line.itemId, kind: "COUNT" as const, baseQuantity: line.countedBase - line.expectedBase, expectedBase: line.expectedBase, countedBase: line.countedBase, stockCountId: count.id, createdById: user.id })),
      });
    }
    return { counted: lines.length, changed: changes.length };
  });
}
