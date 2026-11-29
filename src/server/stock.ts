import { z } from "zod";
import { valueOf, weightedAverage } from "@/lib/allocate";
import { isDateString, toDbDate } from "@/lib/dates";
import { AppError } from "@/lib/errors";
import { getDb } from "./db";
import { rebalanceSupplier } from "./ledger";
import { lockOrder, lockStock, lockSupplier, type Tx } from "./locks";
import type { CurrentUser } from "./session";

/** Stock of each item in base units: the sum of its moves. */
export async function stockLevels(itemIds?: string[], db: Tx | ReturnType<typeof getDb> = getDb()) {
  const rows = await db.stockMove.groupBy({ by: ["itemId"], where: itemIds ? { itemId: { in: itemIds } } : undefined, _sum: { baseQuantity: true } });
  return new Map(rows.map((row) => [row.itemId, row._sum.baseQuantity ?? 0]));
}

/** Items whose stock is below their "buy more" level. */
export async function lowStockItems() {
  const items = await getDb().item.findMany({ where: { active: true, reorderBase: { not: null } }, select: { id: true, reorderBase: true } });
  const stock = await stockLevels(items.map((item) => item.id));
  return items.filter((item) => (stock.get(item.id) ?? 0) < (item.reorderBase ?? 0)).map((item) => item.id);
}

/**
 * True when another stock move touched the items of `moves` after them. A reversal then could make
 * the stock or the average cost wrong. The check leaves out the moves themselves by ID (a filter on
 * a link field would also leave out every move whose link is empty).
 */
export async function laterMoves(tx: Tx, moves: { id: string; itemId: string; at: Date }[]) {
  if (moves.length === 0) return false;
  const after = moves.reduce((latest, move) => (move.at > latest ? move.at : latest), moves[0].at);
  const count = await tx.stockMove.count({
    where: { itemId: { in: [...new Set(moves.map((move) => move.itemId))] }, at: { gt: after }, id: { notIn: moves.map((move) => move.id) } },
  });
  return count > 0;
}

const money = z.number().int().min(0).max(1_000_000_000);

export const purchaseInput = z.object({
  kind: z.enum(["GODOWN", "SHOP_BILL", "OPENING"]).default("GODOWN"),
  supplierName: z.string().trim().min(1).max(80),
  billDate: z.string().refine(isDateString),
  billNumber: z.string().trim().max(40).default(""),
  note: z.string().max(500).default(""),
  requestId: z.string().min(8).max(64),
  allowDuplicate: z.boolean().default(false),
  shopId: z.string().nullable().default(null),
  amountPaise: money.default(0),
  paidPaise: money,
  accountId: z.string().nullable(),
  lines: z.array(z.object({ itemId: z.string().min(1), unitId: z.string().min(1), quantity: z.number().int().min(1).max(99999), unitPricePaise: money })).default([]),
});
export type PurchaseInput = z.infer<typeof purchaseInput>;

/**
 * Saves a bill. A godown bill adds stock and updates the average cost; a shop bill (kirana) and an
 * opening due have an amount only. Money paid now goes to this bill first; any supplier credit
 * then goes to open bills, oldest first. A repeated send with the same request ID does nothing.
 */
export async function savePurchase(user: CurrentUser, input: PurchaseInput, photo?: { data: Uint8Array<ArrayBuffer>; type: string }) {
  const db = getDb();
  const existing = await db.purchase.findUnique({ where: { requestId: input.requestId }, select: { id: true, totalPaise: true } });
  if (existing) return existing;

  const godown = input.kind === "GODOWN";
  if (godown && input.lines.length === 0) throw new AppError("checkForm");
  if (!godown && (input.lines.length > 0 || input.amountPaise <= 0)) throw new AppError("amountInvalid");
  if (input.kind === "SHOP_BILL" && !input.shopId) throw new AppError("selectShop");
  if (input.paidPaise > 0 && !input.accountId) throw new AppError("selectAccount");

  const units = await db.itemUnit.findMany({ where: { id: { in: input.lines.map((line) => line.unitId) } }, select: { id: true, itemId: true, factor: true } });
  const unitById = new Map(units.map((unit) => [unit.id, unit]));
  const lines = input.lines.map((line) => {
    const unit = unitById.get(line.unitId);
    if (!unit || unit.itemId !== line.itemId) throw new AppError("itemGone");
    return { ...line, baseQuantity: line.quantity * unit.factor, totalPaise: line.quantity * line.unitPricePaise };
  });
  const totalPaise = godown ? lines.reduce((sum, line) => sum + line.totalPaise, 0) : input.amountPaise;
  if (input.paidPaise > totalPaise) throw new AppError("paidTooMuch");

  return db.$transaction(async (tx) => {
    if (godown) await lockStock(tx);
    const supplier = await tx.supplier.upsert({ where: { name: input.supplierName }, create: { name: input.supplierName }, update: {} });
    await lockSupplier(tx, supplier.id);
    if (input.billNumber && !input.allowDuplicate) {
      const same = await tx.purchase.count({ where: { supplierId: supplier.id, billNumber: input.billNumber, reversedAt: null } });
      if (same > 0) throw new AppError("duplicateBill", input.billNumber);
    }

    // New average cost for each item, with all lines of the same item taken together.
    const previous = new Map<string, number | null>();
    if (godown) {
      const itemIds = [...new Set(lines.map((line) => line.itemId))];
      const [stock, items] = await Promise.all([stockLevels(itemIds, tx), tx.item.findMany({ where: { id: { in: itemIds } }, select: { id: true, avgCost: true } })]);
      for (const item of items) {
        previous.set(item.id, item.avgCost);
        const mine = lines.filter((line) => line.itemId === item.id);
        const avg = weightedAverage(
          stock.get(item.id) ?? 0,
          item.avgCost,
          mine.reduce((sum, line) => sum + line.baseQuantity, 0),
          mine.reduce((sum, line) => sum + line.totalPaise, 0),
        );
        await tx.item.update({ where: { id: item.id }, data: { avgCost: avg, costPaise: avg === null ? null : Math.round(avg) } });
      }
    }

    const purchase = await tx.purchase.create({
      data: {
        kind: input.kind,
        supplierId: supplier.id,
        shopId: input.kind === "SHOP_BILL" ? input.shopId : null,
        billNumber: input.billNumber,
        billDate: toDbDate(input.billDate),
        totalPaise,
        note: input.note.trim(),
        requestId: input.requestId,
        createdById: user.id,
        photo: photo?.data,
        photoType: photo?.type,
        lines: {
          create: lines.map((line) => ({
            itemId: line.itemId,
            unitId: line.unitId,
            quantity: line.quantity,
            baseQuantity: line.baseQuantity,
            unitPricePaise: line.unitPricePaise,
            totalPaise: line.totalPaise,
            prevAvgCost: previous.get(line.itemId) ?? null,
          })),
        },
      },
    });
    if (godown) {
      await tx.stockMove.createMany({
        data: lines.map((line) => ({ itemId: line.itemId, kind: "PURCHASE" as const, baseQuantity: line.baseQuantity, costTotalPaise: line.totalPaise, purchaseId: purchase.id, createdById: user.id })),
      });
    }
    if (input.paidPaise > 0 && input.accountId) {
      const payment = await tx.moneyEntry.create({
        data: { date: toDbDate(input.billDate), accountId: input.accountId, amountPaise: -input.paidPaise, kind: "SUPPLIER_PAYMENT", category: supplier.name, note: input.note.trim(), purchaseId: purchase.id, supplierId: supplier.id, createdById: user.id },
      });
      // Paid on this bill: it goes to this bill first.
      await tx.paymentAllocation.create({ data: { entryId: payment.id, purchaseId: purchase.id, amountPaise: input.paidPaise } });
    }
    await rebalanceSupplier(tx, supplier.id);
    return { id: purchase.id, totalPaise };
  });
}

/**
 * Cancels a bill. Its stock goes back out at the same cost, and the item cost returns to what it
 * was. Payments are not refunded: they become credit with the supplier. A godown bill can be
 * cancelled only while no later stock move touched its items.
 */
export async function reversePurchase(user: CurrentUser, purchaseId: string) {
  await getDb().$transaction(async (tx) => {
    await lockStock(tx);
    const purchase = await tx.purchase.findUnique({ where: { id: purchaseId }, include: { lines: true, stockMoves: true } });
    if (!purchase) throw new AppError("notFound");
    await lockSupplier(tx, purchase.supplierId);
    if (purchase.reversedAt) throw new AppError("alreadyReversed");
    if (purchase.kind === "GODOWN" && purchase.stockMoves.length) {
      const itemIds = [...new Set(purchase.lines.map((line) => line.itemId))];
      if (await laterMoves(tx, purchase.stockMoves)) throw new AppError("laterActivity");
      await tx.stockMove.createMany({
        data: purchase.stockMoves
          .filter((move) => !move.reversesId)
          .map((move) => ({ itemId: move.itemId, kind: "PURCHASE" as const, baseQuantity: -move.baseQuantity, costTotalPaise: move.costTotalPaise === null ? null : -move.costTotalPaise, purchaseId, reversesId: move.id, createdById: user.id })),
      });
      // A bill from before the average cost existed (no request ID) has no saved old cost; the item keeps its cost.
      const legacy = purchase.requestId === null;
      if (!legacy) {
        for (const itemId of itemIds) {
          const before = purchase.lines.find((line) => line.itemId === itemId)?.prevAvgCost ?? null;
          await tx.item.update({ where: { id: itemId }, data: { avgCost: before, costPaise: before === null ? null : Math.round(before) } });
        }
      }
    }
    await tx.purchase.update({ where: { id: purchaseId }, data: { reversedAt: new Date() } });
    await tx.paymentAllocation.updateMany({ where: { purchaseId, releasedAt: null }, data: { releasedAt: new Date() } });
    await rebalanceSupplier(tx, purchase.supplierId);
  });
}

/** Sets the packed quantity of one order line. `version` must match, so a change from an old screen is refused. */
export async function setPacked(lineId: string, packedQuantity: number | null, version: number) {
  return getDb().$transaction(async (tx) => {
    const line = await tx.orderLine.findUnique({ where: { id: lineId }, select: { orderId: true } });
    if (!line) throw new AppError("staleChange");
    // The same lock as delivery: a tick cannot land between the delivery read and its save.
    await lockOrder(tx, line.orderId);
    const changed = await tx.orderLine.updateMany({
      where: { id: lineId, packedVersion: version, order: { deliveredAt: null } },
      data: { packedQuantity, packedVersion: { increment: 1 } },
    });
    if (changed.count === 0) throw new AppError("staleChange");
    return version + 1;
  });
}

/**
 * The bag of one shop left the godown. Its packed quantities leave godown stock, each with its
 * value at today's average cost. Every line must be packed (0 is allowed). A second request does nothing.
 */
export async function deliverOrder(user: CurrentUser, orderId: string) {
  await getDb().$transaction(async (tx) => {
    await lockStock(tx);
    await lockOrder(tx, orderId);
    const order = await tx.order.findUnique({ where: { id: orderId }, include: { lines: { include: { item: { select: { avgCost: true } } } } } });
    if (!order) throw new AppError("notFound");
    if (order.deliveredAt) return;
    if (order.lines.some((line) => line.packedQuantity === null)) throw new AppError("notAllPacked");
    const now = new Date();
    await tx.order.update({ where: { id: orderId }, data: { deliveredAt: now, lockedAt: order.lockedAt ?? now } });
    const moves = order.lines
      .filter((line) => (line.packedQuantity ?? 0) > 0)
      .map((line) => {
        // The factor saved with the line, so a later unit change does not change this delivery.
        const base = (line.packedQuantity ?? 0) * (line.baseQuantity / line.quantity);
        return { itemId: line.itemId, kind: "DELIVERY" as const, baseQuantity: -base, costTotalPaise: valueOf(-base, line.item.avgCost), orderId, createdById: user.id };
      });
    if (moves.length) await tx.stockMove.createMany({ data: moves });
  });
}

/** Takes back a delivery marked by mistake: each move is reversed at its own cost. */
export async function undoDelivery(user: CurrentUser, orderId: string) {
  await getDb().$transaction(async (tx) => {
    await lockStock(tx);
    await lockOrder(tx, orderId);
    const order = await tx.order.findUnique({ where: { id: orderId }, select: { deliveredAt: true } });
    if (!order?.deliveredAt) return;
    const moves = await tx.stockMove.findMany({ where: { orderId, kind: "DELIVERY", reversesId: null, reversedBy: null } });
    // A later bill changes the average cost, so the goods could not come back at the cost they left at.
    if (await laterMoves(tx, moves)) throw new AppError("laterActivity");
    if (moves.length) {
      await tx.stockMove.createMany({
        data: moves.map((move) => ({ itemId: move.itemId, kind: "DELIVERY" as const, baseQuantity: -move.baseQuantity, costTotalPaise: move.costTotalPaise === null ? null : -move.costTotalPaise, orderId, reversesId: move.id, createdById: user.id })),
      });
    }
    await tx.order.update({ where: { id: orderId }, data: { deliveredAt: null } });
  });
}

export const countInput = z.array(z.object({ itemId: z.string().min(1), countedBase: z.number().int().min(0).max(10_000_000) })).min(1).max(1000);

/** Saves a stock count. Only items whose count differs get a move, valued at the average cost. */
export async function saveCount(user: CurrentUser, lines: z.infer<typeof countInput>) {
  return getDb().$transaction(async (tx) => {
    await lockStock(tx);
    const itemIds = lines.map((line) => line.itemId);
    const [expected, items] = await Promise.all([stockLevels(itemIds, tx), tx.item.findMany({ where: { id: { in: itemIds } }, select: { id: true, avgCost: true } })]);
    const avg = new Map(items.map((item) => [item.id, item.avgCost]));
    const count = await tx.stockCount.create({ data: { createdById: user.id } });
    const changes = lines.map((line) => ({ ...line, expectedBase: expected.get(line.itemId) ?? 0 })).filter((line) => line.countedBase !== line.expectedBase);
    if (changes.length) {
      await tx.stockMove.createMany({
        data: changes.map((line) => {
          const diff = line.countedBase - line.expectedBase;
          return { itemId: line.itemId, kind: "COUNT" as const, baseQuantity: diff, costTotalPaise: valueOf(diff, avg.get(line.itemId) ?? null), expectedBase: line.expectedBase, countedBase: line.countedBase, stockCountId: count.id, createdById: user.id };
        }),
      });
    }
    return { counted: lines.length, changed: changes.length };
  });
}

/** Cancels a stock count, but only while no later stock move touched its items. */
export async function reverseCount(user: CurrentUser, countId: string) {
  await getDb().$transaction(async (tx) => {
    await lockStock(tx);
    const count = await tx.stockCount.findUnique({ where: { id: countId }, include: { moves: { where: { reversesId: null } } } });
    if (!count) throw new AppError("notFound");
    if (count.reversedAt) throw new AppError("alreadyReversed");
    if (await laterMoves(tx, count.moves)) throw new AppError("laterActivity");
    if (count.moves.length) {
      await tx.stockMove.createMany({
        data: count.moves.map((move) => ({ itemId: move.itemId, kind: "COUNT" as const, baseQuantity: -move.baseQuantity, costTotalPaise: move.costTotalPaise === null ? null : -move.costTotalPaise, stockCountId: countId, reversesId: move.id, createdById: user.id })),
      });
    }
    await tx.stockCount.update({ where: { id: countId }, data: { reversedAt: new Date() } });
  });
}
