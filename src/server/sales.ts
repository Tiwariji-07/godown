import { z } from "zod";
import { valueOf } from "@/lib/allocate";
import { isDateString, toDbDate } from "@/lib/dates";
import { AppError } from "@/lib/errors";
import { getDb } from "./db";
import { rebalanceBuyer } from "./ledger";
import { lockBuyer, lockStock } from "./locks";
import type { CurrentUser } from "./session";

/** Price for one unit for a buyer: their fixed price, or the average cost plus their margin. Null when the cost is not known. */
export function suggestedPrice(avgCost: number | null, factor: number, marginBps: number, fixedPaise: number | undefined) {
  if (fixedPaise !== undefined) return fixedPaise;
  if (avgCost === null) return null;
  return Math.round(avgCost * factor * (1 + marginBps / 10000));
}

export const buyerInput = z.object({ name: z.string().trim().min(1).max(80), phone: z.string().trim().max(20).default(""), marginBps: z.number().int().min(0).max(100000) });

export async function addBuyer(input: z.infer<typeof buyerInput>) {
  try {
    return await getDb().buyer.create({ data: input });
  } catch {
    throw new AppError("buyerExists");
  }
}

export async function editBuyer(id: string, input: z.infer<typeof buyerInput> & { active: boolean }) {
  try {
    await getDb().buyer.update({ where: { id }, data: input });
  } catch {
    throw new AppError("buyerExists");
  }
}

/** Sets or removes (null) a fixed price for one item and unit. */
export async function setBuyerPrice(buyerId: string, itemId: string, unitId: string, pricePaise: number | null) {
  const db = getDb();
  if (pricePaise === null) await db.buyerPrice.deleteMany({ where: { buyerId, itemId, unitId } });
  else await db.buyerPrice.upsert({ where: { buyerId_itemId_unitId: { buyerId, itemId, unitId } }, create: { buyerId, itemId, unitId, pricePaise }, update: { pricePaise } });
}

const money = z.number().int().min(0).max(1_000_000_000);

export const saleInput = z.object({
  requestId: z.string().min(8).max(64),
  buyerId: z.string().min(1),
  saleDate: z.string().refine(isDateString),
  note: z.string().max(500).default(""),
  paidPaise: money,
  accountId: z.string().nullable(),
  lines: z.array(z.object({ itemId: z.string().min(1), unitId: z.string().min(1), quantity: z.number().int().min(1).max(99999), unitPricePaise: money })).min(1),
});

/**
 * Goods sold to an outside buyer: they leave godown stock at today's average cost, the price is
 * kept as sold, and money received now goes to this sale first.
 */
export async function saveSale(user: CurrentUser, input: z.infer<typeof saleInput>) {
  const db = getDb();
  const existing = await db.sale.findUnique({ where: { requestId: input.requestId }, select: { id: true } });
  if (existing) return existing;
  const units = await db.itemUnit.findMany({ where: { id: { in: input.lines.map((line) => line.unitId) } }, select: { id: true, itemId: true, factor: true } });
  const unitById = new Map(units.map((unit) => [unit.id, unit]));
  const lines = input.lines.map((line) => {
    const unit = unitById.get(line.unitId);
    if (!unit || unit.itemId !== line.itemId) throw new AppError("itemGone");
    return { ...line, baseQuantity: line.quantity * unit.factor, totalPaise: line.quantity * line.unitPricePaise };
  });
  const totalPaise = lines.reduce((sum, line) => sum + line.totalPaise, 0);
  if (input.paidPaise > totalPaise) throw new AppError("paidTooMuch");
  if (input.paidPaise > 0 && !input.accountId) throw new AppError("selectAccount");

  return db.$transaction(async (tx) => {
    await lockStock(tx);
    await lockBuyer(tx, input.buyerId);
    const buyer = await tx.buyer.findUnique({ where: { id: input.buyerId } });
    if (!buyer) throw new AppError("notFound");
    const items = await tx.item.findMany({ where: { id: { in: lines.map((line) => line.itemId) } }, select: { id: true, avgCost: true } });
    const avg = new Map(items.map((item) => [item.id, item.avgCost]));
    const sale = await tx.sale.create({
      data: {
        buyerId: buyer.id,
        saleDate: toDbDate(input.saleDate),
        totalPaise,
        note: input.note.trim(),
        requestId: input.requestId,
        createdById: user.id,
        lines: { create: lines.map(({ itemId, unitId, quantity, baseQuantity, unitPricePaise, totalPaise: lineTotal }) => ({ itemId, unitId, quantity, baseQuantity, unitPricePaise, totalPaise: lineTotal })) },
      },
    });
    await tx.stockMove.createMany({
      data: lines.map((line) => ({ itemId: line.itemId, kind: "SALE" as const, baseQuantity: -line.baseQuantity, costTotalPaise: valueOf(-line.baseQuantity, avg.get(line.itemId) ?? null), saleId: sale.id, createdById: user.id })),
    });
    if (input.paidPaise > 0 && input.accountId) {
      const payment = await tx.moneyEntry.create({
        data: { date: toDbDate(input.saleDate), accountId: input.accountId, amountPaise: input.paidPaise, kind: "BUYER_PAYMENT", category: buyer.name, buyerId: buyer.id, createdById: user.id },
      });
      await tx.saleAllocation.create({ data: { entryId: payment.id, saleId: sale.id, amountPaise: input.paidPaise } });
    }
    await rebalanceBuyer(tx, buyer.id);
    return { id: sale.id };
  });
}

/** An amount the buyer owed before the app started. No goods move. */
export async function addBuyerOpening(user: CurrentUser, input: { requestId: string; buyerId: string; date: string; amountPaise: number }) {
  const db = getDb();
  if (await db.sale.findUnique({ where: { requestId: input.requestId } })) return;
  await db.$transaction(async (tx) => {
    await lockBuyer(tx, input.buyerId);
    await tx.sale.create({ data: { kind: "OPENING", buyerId: input.buyerId, saleDate: toDbDate(input.date), totalPaise: input.amountPaise, requestId: input.requestId, createdById: user.id } });
    await rebalanceBuyer(tx, input.buyerId);
  });
}

/** Cancels a sale: the goods come back at the same cost; money received becomes the buyer's credit. */
export async function reverseSale(user: CurrentUser, saleId: string) {
  await getDb().$transaction(async (tx) => {
    await lockStock(tx);
    const sale = await tx.sale.findUnique({ where: { id: saleId }, include: { stockMoves: { where: { reversesId: null } } } });
    if (!sale) throw new AppError("notFound");
    await lockBuyer(tx, sale.buyerId);
    if (sale.reversedAt) throw new AppError("alreadyReversed");
    if (sale.stockMoves.length) {
      const at = sale.stockMoves[0].at;
      const later = await tx.stockMove.count({ where: { itemId: { in: sale.stockMoves.map((move) => move.itemId) }, at: { gt: at }, NOT: { saleId } } });
      if (later > 0) throw new AppError("laterActivity");
      await tx.stockMove.createMany({
        data: sale.stockMoves.map((move) => ({ itemId: move.itemId, kind: "SALE" as const, baseQuantity: -move.baseQuantity, costTotalPaise: move.costTotalPaise === null ? null : -move.costTotalPaise, saleId, reversesId: move.id, createdById: user.id })),
      });
    }
    await tx.sale.update({ where: { id: saleId }, data: { reversedAt: new Date() } });
    await tx.saleAllocation.updateMany({ where: { saleId, releasedAt: null }, data: { releasedAt: new Date() } });
    await rebalanceBuyer(tx, sale.buyerId);
  });
}
