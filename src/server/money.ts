import { randomUUID } from "node:crypto";
import { z } from "zod";
import { isDateString, istToday, toDbDate } from "@/lib/dates";
import { AppError } from "@/lib/errors";
import { getDb } from "./db";
import { rebalanceBuyer, rebalanceSupplier } from "./ledger";
import { lockBuyer, lockClose, lockSupplier } from "./locks";
import type { CurrentUser } from "./session";

export const CASH_ACCOUNT = "Cash in hand";
export const EXPENSE_CATEGORIES = ["RENT", "WAGES", "ELECTRICITY", "PETROL", "GODOWN", "OTHER"] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

type Db = ReturnType<typeof getDb>;
type Tx = Parameters<Parameters<Db["$transaction"]>[0]>[0];

const dateString = z.string().refine(isDateString, "Bad date");
const requestId = z.string().min(8).max(64);

/** A repeated send with the same request ID must not save money two times. */
async function alreadySaved(id: string) {
  return (await getDb().moneyEntry.count({ where: { requestId: id } })) > 0;
}

/** The cash account always exists. */
export const ensureCashAccount = (db: Db | Tx = getDb()) => db.account.upsert({ where: { name: CASH_ACCOUNT }, create: { name: CASH_ACCOUNT, kind: "CASH", sortOrder: -1 }, update: {} });

/**
 * The account that gets a shop's cash: its own active cash account (for example, the kirana cash
 * that one person keeps), else "Cash in hand". A saved cash entry stays in the account it went to.
 */
export async function shopCashAccount(db: Db | Tx, shopId: string) {
  const own = await db.account.findFirst({ where: { shopId, kind: "CASH", active: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] });
  return own ?? ensureCashAccount(db);
}

/** Every active account with its balance (the sum of its entries). */
export async function accountBalances() {
  const db = getDb();
  await ensureCashAccount(db);
  const [accounts, sums] = await Promise.all([
    db.account.findMany({ where: { active: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true, kind: true, shopId: true, shop: { select: { name: true } } } }),
    db.moneyEntry.groupBy({ by: ["accountId"], _sum: { amountPaise: true } }),
  ]);
  const balance = new Map(sums.map((row) => [row.accountId, row._sum.amountPaise ?? 0]));
  return accounts.map((account) => ({ ...account, balancePaise: balance.get(account.id) ?? 0 }));
}

export const closeInput = z.object({
  shopId: z.string().min(1),
  salesDate: dateString,
  /** Left out: the saved cash count stays (the UPI import changes UPI only). */
  ownerCashPaise: z.number().int().min(0).nullable().optional(),
  upiPaise: z.number().int().min(0).nullable(),
  /** The bank account of the UPI money. Left out: the first active bank account of the shop. */
  bankAccountId: z.string().min(1).optional(),
});

/**
 * Saves the owner's cash count and the UPI total of one shop for one sales day. Each value is one
 * money entry: cash into the shop's own cash account (else "Cash in hand"), UPI into the shop's
 * bank account. A changed value updates its entry, and the audit log keeps the old value.
 */
export async function saveClose(user: CurrentUser, input: z.infer<typeof closeInput>) {
  const db = getDb();
  await db.$transaction(async (tx) => {
    // Two saves of the same shop and day run one after the other, so they cannot make two entries.
    await lockClose(tx, input.shopId, input.salesDate);
    const salesDate = toDbDate(input.salesDate);
    const before = await tx.dailyClose.findUnique({ where: { shopId_salesDate: { shopId: input.shopId, salesDate } } });
    // Read under the lock, so a cash count saved a moment ago is not lost.
    const values = { ownerCashPaise: input.ownerCashPaise === undefined ? (before?.ownerCashPaise ?? null) : input.ownerCashPaise, upiPaise: input.upiPaise };
    const close = await tx.dailyClose.upsert({
      where: { shopId_salesDate: { shopId: input.shopId, salesDate } },
      create: { shopId: input.shopId, salesDate, ...values, closedAt: new Date() },
      update: { ...values, closedAt: new Date() },
    });
    for (const field of ["ownerCashPaise", "upiPaise"] as const) {
      const oldValue = before?.[field] ?? null;
      if (oldValue !== values[field]) await tx.auditLog.create({ data: { userId: user.id, entity: "DailyClose", entityId: close.id, field, oldValue: oldValue?.toString() ?? null, newValue: values[field]?.toString() ?? null } });
    }

    const cash = await shopCashAccount(tx, input.shopId);
    const bank = input.bankAccountId
      ? await tx.account.findFirst({ where: { id: input.bankAccountId, shopId: input.shopId, kind: "BANK" } })
      : await tx.account.findFirst({ where: { shopId: input.shopId, kind: "BANK", active: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] });
    if ((input.upiPaise || input.bankAccountId) && !bank) throw new AppError("noBankForShop");
    const wanted: { kind: "CASH_SALE" | "UPI_SALE"; accountId: string | undefined; amount: number }[] = [
      { kind: "CASH_SALE", accountId: cash.id, amount: values.ownerCashPaise ?? 0 },
      { kind: "UPI_SALE", accountId: bank?.id, amount: values.upiPaise ?? 0 },
    ];
    for (const entry of wanted) {
      const existing = await tx.moneyEntry.findFirst({ where: { closeId: close.id, kind: entry.kind } });
      if (existing) {
        // A named bank account also moves the saved UPI entry to that account.
        const moveAccount = entry.kind === "UPI_SALE" && input.bankAccountId && entry.accountId && existing.accountId !== entry.accountId;
        if (moveAccount) {
          await tx.moneyEntry.update({ where: { id: existing.id }, data: { accountId: entry.accountId } });
          await tx.auditLog.create({ data: { userId: user.id, entity: "MoneyEntry", entityId: existing.id, field: "accountId", oldValue: existing.accountId, newValue: entry.accountId ?? null } });
        }
        if (existing.amountPaise !== entry.amount) {
          await tx.moneyEntry.update({ where: { id: existing.id }, data: { amountPaise: entry.amount } });
          await tx.auditLog.create({ data: { userId: user.id, entity: "MoneyEntry", entityId: existing.id, field: "amountPaise", oldValue: String(existing.amountPaise), newValue: String(entry.amount) } });
        }
      } else if (entry.amount > 0 && entry.accountId) {
        await tx.moneyEntry.create({ data: { date: salesDate, accountId: entry.accountId, amountPaise: entry.amount, kind: entry.kind, shopId: input.shopId, closeId: close.id, createdById: user.id } });
      }
    }
  });
}

export const expenseInput = z.object({
  requestId,
  date: dateString,
  accountId: z.string().min(1),
  amountPaise: z.number().int().min(1),
  category: z.enum(EXPENSE_CATEGORIES),
  shopId: z.string().nullable(),
  note: z.string().max(300).default(""),
});

export async function addExpense(user: CurrentUser, input: z.infer<typeof expenseInput>) {
  if (await alreadySaved(input.requestId)) return;
  await getDb().moneyEntry.create({
    data: { requestId: input.requestId, date: toDbDate(input.date), accountId: input.accountId, amountPaise: -input.amountPaise, kind: "EXPENSE", category: input.category, shopId: input.shopId, note: input.note.trim(), createdById: user.id },
  });
}

export const incomeInput = z.object({ requestId, date: dateString, accountId: z.string().min(1), amountPaise: z.number().int().min(1), shopId: z.string().nullable(), note: z.string().max(300).default("") });

/** Money in that is not a shop sale, for example a refund or rent received. It counts as income. */
export async function addOtherIncome(user: CurrentUser, input: z.infer<typeof incomeInput>) {
  if (await alreadySaved(input.requestId)) return;
  await getDb().moneyEntry.create({ data: { requestId: input.requestId, date: toDbDate(input.date), accountId: input.accountId, amountPaise: input.amountPaise, kind: "OTHER", shopId: input.shopId, note: input.note.trim(), createdById: user.id } });
}

export const openingInput = z.object({ requestId, accountId: z.string().min(1), amountPaise: z.number().int(), date: dateString });

/** The balance of an account on the day the app starts. It is not income and not an expense. */
export async function addOpeningBalance(user: CurrentUser, input: z.infer<typeof openingInput>) {
  if (await alreadySaved(input.requestId)) return;
  await getDb().moneyEntry.create({ data: { requestId: input.requestId, date: toDbDate(input.date), accountId: input.accountId, amountPaise: input.amountPaise, kind: "OPENING", createdById: user.id } });
}

export const partyPaymentInput = z.object({ requestId, partyId: z.string().min(1), accountId: z.string().min(1), amountPaise: z.number().int().min(1), date: dateString, note: z.string().max(300).default("") });

/** Pays a supplier. The money goes to their open bills, oldest first; the rest is credit. */
export async function paySupplier(user: CurrentUser, input: z.infer<typeof partyPaymentInput>) {
  if (await alreadySaved(input.requestId)) return;
  await getDb().$transaction(async (tx) => {
    await lockSupplier(tx, input.partyId);
    const supplier = await tx.supplier.findUnique({ where: { id: input.partyId } });
    if (!supplier) throw new AppError("notFound");
    await tx.moneyEntry.create({
      data: { requestId: input.requestId, date: toDbDate(input.date), accountId: input.accountId, amountPaise: -input.amountPaise, kind: "SUPPLIER_PAYMENT", category: supplier.name, supplierId: supplier.id, note: input.note.trim(), createdById: user.id },
    });
    await rebalanceSupplier(tx, supplier.id);
  });
}

/** Money received from an outside buyer. It goes to their open sales, oldest first. */
export async function receiveFromBuyer(user: CurrentUser, input: z.infer<typeof partyPaymentInput>) {
  if (await alreadySaved(input.requestId)) return;
  await getDb().$transaction(async (tx) => {
    await lockBuyer(tx, input.partyId);
    const buyer = await tx.buyer.findUnique({ where: { id: input.partyId } });
    if (!buyer) throw new AppError("notFound");
    await tx.moneyEntry.create({
      data: { requestId: input.requestId, date: toDbDate(input.date), accountId: input.accountId, amountPaise: input.amountPaise, kind: "BUYER_PAYMENT", category: buyer.name, buyerId: buyer.id, note: input.note.trim(), createdById: user.id },
    });
    await rebalanceBuyer(tx, buyer.id);
  });
}

export const transferInput = z.object({ requestId, date: dateString, fromId: z.string().min(1), toId: z.string().min(1), amountPaise: z.number().int().min(1), note: z.string().max(300).default("") });

/** Moves money between two accounts: two entries with the same group. Profit does not change. */
export async function addTransfer(user: CurrentUser, input: z.infer<typeof transferInput>) {
  if (input.fromId === input.toId) throw new AppError("sameAccounts");
  if (await alreadySaved(input.requestId)) return;
  const group = randomUUID();
  const base = { date: toDbDate(input.date), kind: "TRANSFER" as const, note: input.note.trim(), transferGroup: group, createdById: user.id };
  await getDb().moneyEntry.createMany({
    data: [
      { ...base, accountId: input.fromId, amountPaise: -input.amountPaise, requestId: input.requestId },
      { ...base, accountId: input.toId, amountPaise: input.amountPaise },
    ],
  });
}

/**
 * Fixes a wrong entry without deleting it: a new entry with the opposite amount. Both sides of a
 * transfer are reversed together. Sales from "Close the day" are changed on that screen instead.
 */
export async function reverseEntry(user: CurrentUser, entryId: string) {
  await getDb().$transaction(async (tx) => {
    const entry = await tx.moneyEntry.findUnique({ where: { id: entryId }, include: { reversedBy: true } });
    if (!entry || entry.reversedBy || entry.reversesId) throw new AppError("cannotReverse");
    if (entry.closeId) throw new AppError("reverseOnClose");
    if (entry.supplierId) await lockSupplier(tx, entry.supplierId);
    if (entry.buyerId) await lockBuyer(tx, entry.buyerId);
    const group = entry.transferGroup ? await tx.moneyEntry.findMany({ where: { transferGroup: entry.transferGroup, reversesId: null } }) : [entry];
    const reversedGroup = entry.transferGroup ? randomUUID() : null;
    for (const original of group) {
      await tx.moneyEntry.create({
        data: {
          date: toDbDate(istToday()),
          accountId: original.accountId,
          amountPaise: -original.amountPaise,
          kind: original.kind,
          shopId: original.shopId,
          category: original.category,
          note: original.note,
          purchaseId: original.purchaseId,
          supplierId: original.supplierId,
          buyerId: original.buyerId,
          transferGroup: reversedGroup,
          reversesId: original.id,
          createdById: user.id,
        },
      });
    }
    // A reversed payment paid nothing: its bills are due again, and other credit may pay them.
    await tx.paymentAllocation.updateMany({ where: { entryId: entry.id, releasedAt: null }, data: { releasedAt: new Date() } });
    await tx.saleAllocation.updateMany({ where: { entryId: entry.id, releasedAt: null }, data: { releasedAt: new Date() } });
    if (entry.supplierId) await rebalanceSupplier(tx, entry.supplierId);
    if (entry.buyerId) await rebalanceBuyer(tx, entry.buyerId);
  });
}

export const accountInput = z.object({ name: z.string().trim().min(1).max(60), kind: z.enum(["CASH", "BANK"]), shopId: z.string().nullable() });

export async function addAccount(input: z.infer<typeof accountInput>) {
  try {
    // A bank account: the shop whose UPI goes in. A cash account: the shop whose cash goes in.
    await getDb().account.create({ data: { name: input.name, kind: input.kind, shopId: input.name === CASH_ACCOUNT ? null : input.shopId } });
  } catch {
    throw new AppError("accountExists");
  }
}

export const accountEditInput = z.object({ id: z.string().min(1), name: z.string().trim().min(1).max(60), shopId: z.string().nullable(), active: z.boolean() });

export async function editAccount(input: z.infer<typeof accountEditInput>) {
  try {
    const account = await getDb().account.findUniqueOrThrow({ where: { id: input.id } });
    await getDb().account.update({ where: { id: input.id }, data: { name: input.name, shopId: account.name === CASH_ACCOUNT ? null : input.shopId, active: account.name === CASH_ACCOUNT ? true : input.active } });
  } catch {
    throw new AppError("accountExists");
  }
}

export const supplierEditInput = z.object({ id: z.string().min(1), name: z.string().trim().min(1).max(80), phone: z.string().trim().max(20).default(""), active: z.boolean() });

export async function editSupplier(input: z.infer<typeof supplierEditInput>) {
  try {
    await getDb().supplier.update({ where: { id: input.id }, data: { name: input.name, phone: input.phone, active: input.active } });
  } catch {
    throw new AppError("supplierExists");
  }
}
