import { allocateOldestFirst } from "@/lib/allocate";
import { getDb } from "./db";
import type { Tx } from "./locks";

/**
 * Dues with suppliers (money we owe) and buyers (money owed to us).
 * A bill's paid amount is the sum of its active allocations. Free payment money is credit,
 * and it goes to the next open bill. Call the rebalance after every bill, payment or reversal,
 * inside the transaction and after the lock of that supplier or buyer.
 */

export async function rebalanceSupplier(tx: Tx, supplierId: string) {
  const [bills, payments] = await Promise.all([
    tx.purchase.findMany({
      where: { supplierId, reversedAt: null },
      orderBy: [{ billDate: "asc" }, { createdAt: "asc" }],
      select: { id: true, totalPaise: true, allocations: { where: { releasedAt: null }, select: { amountPaise: true } } },
    }),
    tx.moneyEntry.findMany({
      where: { supplierId, kind: "SUPPLIER_PAYMENT", reversesId: null, reversedBy: null },
      orderBy: [{ date: "asc" }, { createdAt: "asc" }],
      select: { id: true, amountPaise: true, allocations: { where: { releasedAt: null }, select: { amountPaise: true } } },
    }),
  ]);
  const sum = (rows: { amountPaise: number }[]) => rows.reduce((total, row) => total + row.amountPaise, 0);
  const next = allocateOldestFirst(
    payments.map((payment) => ({ id: payment.id, free: -payment.amountPaise - sum(payment.allocations) })),
    bills.map((bill) => ({ id: bill.id, due: bill.totalPaise - sum(bill.allocations) })),
  );
  if (next.length) await tx.paymentAllocation.createMany({ data: next.map((row) => ({ entryId: row.paymentId, purchaseId: row.billId, amountPaise: row.amount })) });
}

export async function rebalanceBuyer(tx: Tx, buyerId: string) {
  const [sales, payments] = await Promise.all([
    tx.sale.findMany({
      where: { buyerId, reversedAt: null },
      orderBy: [{ saleDate: "asc" }, { createdAt: "asc" }],
      select: { id: true, totalPaise: true, allocations: { where: { releasedAt: null }, select: { amountPaise: true } } },
    }),
    tx.moneyEntry.findMany({
      where: { buyerId, kind: "BUYER_PAYMENT", reversesId: null, reversedBy: null },
      orderBy: [{ date: "asc" }, { createdAt: "asc" }],
      select: { id: true, amountPaise: true, saleAllocations: { where: { releasedAt: null }, select: { amountPaise: true } } },
    }),
  ]);
  const sum = (rows: { amountPaise: number }[]) => rows.reduce((total, row) => total + row.amountPaise, 0);
  const next = allocateOldestFirst(
    payments.map((payment) => ({ id: payment.id, free: payment.amountPaise - sum(payment.saleAllocations) })),
    sales.map((sale) => ({ id: sale.id, due: sale.totalPaise - sum(sale.allocations) })),
  );
  if (next.length) await tx.saleAllocation.createMany({ data: next.map((row) => ({ entryId: row.paymentId, saleId: row.billId, amountPaise: row.amount })) });
}

export type PartyDue = { id: string; name: string; phone: string; active: boolean; duePaise: number; creditPaise: number; oldestOpen: Date | null };

/** Every supplier with what we owe them (open bills) and any credit (money paid in advance). */
export async function supplierDues(): Promise<PartyDue[]> {
  const suppliers = await getDb().supplier.findMany({
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      phone: true,
      active: true,
      purchases: { where: { reversedAt: null }, select: { billDate: true, totalPaise: true, allocations: { where: { releasedAt: null }, select: { amountPaise: true } } } },
      payments: { where: { kind: "SUPPLIER_PAYMENT", reversesId: null, reversedBy: null }, select: { amountPaise: true, allocations: { where: { releasedAt: null }, select: { amountPaise: true } } } },
    },
  });
  return suppliers.map((supplier) => {
    const open = supplier.purchases.map((bill) => ({ date: bill.billDate, due: bill.totalPaise - bill.allocations.reduce((sum, row) => sum + row.amountPaise, 0) })).filter((bill) => bill.due > 0);
    return {
      id: supplier.id,
      name: supplier.name,
      phone: supplier.phone,
      active: supplier.active,
      duePaise: open.reduce((sum, bill) => sum + bill.due, 0),
      creditPaise: supplier.payments.reduce((sum, payment) => sum + (-payment.amountPaise - payment.allocations.reduce((total, row) => total + row.amountPaise, 0)), 0),
      oldestOpen: open.reduce<Date | null>((oldest, bill) => (!oldest || bill.date < oldest ? bill.date : oldest), null),
    };
  });
}

/** Every buyer with what they owe us and any money they paid in advance. */
export async function buyerDues(): Promise<PartyDue[]> {
  const buyers = await getDb().buyer.findMany({
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      phone: true,
      active: true,
      sales: { where: { reversedAt: null }, select: { saleDate: true, totalPaise: true, allocations: { where: { releasedAt: null }, select: { amountPaise: true } } } },
      payments: { where: { kind: "BUYER_PAYMENT", reversesId: null, reversedBy: null }, select: { amountPaise: true, saleAllocations: { where: { releasedAt: null }, select: { amountPaise: true } } } },
    },
  });
  return buyers.map((buyer) => {
    const open = buyer.sales.map((sale) => ({ date: sale.saleDate, due: sale.totalPaise - sale.allocations.reduce((sum, row) => sum + row.amountPaise, 0) })).filter((sale) => sale.due > 0);
    return {
      id: buyer.id,
      name: buyer.name,
      phone: buyer.phone,
      active: buyer.active,
      duePaise: open.reduce((sum, sale) => sum + sale.due, 0),
      creditPaise: buyer.payments.reduce((sum, payment) => sum + (payment.amountPaise - payment.saleAllocations.reduce((total, row) => total + row.amountPaise, 0)), 0),
      oldestOpen: open.reduce<Date | null>((oldest, sale) => (!oldest || sale.date < oldest ? sale.date : oldest), null),
    };
  });
}

/** Paid amount of each bill, from active allocations. */
export const paidOf = (allocations: { amountPaise: number; releasedAt: Date | null }[]) => allocations.filter((row) => !row.releasedAt).reduce((sum, row) => sum + row.amountPaise, 0);
