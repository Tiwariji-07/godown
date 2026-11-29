import { randomUUID } from "node:crypto";
import { z } from "zod";
import { isDateString, istToday, toDbDate } from "@/lib/dates";
import { getDb } from "./db";
import type { CurrentUser } from "./session";

export const CASH_ACCOUNT = "Cash in hand";
export const EXPENSE_CATEGORIES = ["RENT", "WAGES", "ELECTRICITY", "PETROL", "GODOWN", "OTHER"] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export class MoneyError extends Error {}

type Db = ReturnType<typeof getDb>;
type Tx = Parameters<Parameters<Db["$transaction"]>[0]>[0];

/** The cash account always exists. */
export const ensureCashAccount = (db: Db | Tx = getDb()) => db.account.upsert({ where: { name: CASH_ACCOUNT }, create: { name: CASH_ACCOUNT, kind: "CASH", sortOrder: -1 }, update: {} });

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

const dateString = z.string().refine(isDateString, "Bad date");

export const closeInput = z.object({ shopId: z.string().min(1), salesDate: dateString, ownerCashPaise: z.number().int().min(0).nullable(), upiPaise: z.number().int().min(0).nullable() });

/**
 * Saves the owner's cash count and the UPI total of one shop for one sales day. Each value is one
 * money entry (cash into "Cash in hand", UPI into the shop's bank account). A changed value
 * updates its entry, and the audit log keeps the old value.
 */
export async function saveClose(user: CurrentUser, input: z.infer<typeof closeInput>) {
  const db = getDb();
  await db.$transaction(async (tx) => {
    const salesDate = toDbDate(input.salesDate);
    const before = await tx.dailyClose.findUnique({ where: { shopId_salesDate: { shopId: input.shopId, salesDate } } });
    const close = await tx.dailyClose.upsert({
      where: { shopId_salesDate: { shopId: input.shopId, salesDate } },
      create: { shopId: input.shopId, salesDate, ownerCashPaise: input.ownerCashPaise, upiPaise: input.upiPaise, closedAt: new Date() },
      update: { ownerCashPaise: input.ownerCashPaise, upiPaise: input.upiPaise, closedAt: new Date() },
    });
    for (const field of ["ownerCashPaise", "upiPaise"] as const) {
      const oldValue = before?.[field] ?? null;
      if (oldValue !== input[field]) await tx.auditLog.create({ data: { userId: user.id, entity: "DailyClose", entityId: close.id, field, oldValue: oldValue?.toString() ?? null, newValue: input[field]?.toString() ?? null } });
    }

    const cash = await ensureCashAccount(tx);
    const bank = await tx.account.findFirst({ where: { shopId: input.shopId, kind: "BANK", active: true } });
    if (input.upiPaise && !bank) throw new MoneyError("This shop has no bank account yet. Add it under Money → Accounts.");
    const wanted: { kind: "CASH_SALE" | "UPI_SALE"; accountId: string | undefined; amount: number }[] = [
      { kind: "CASH_SALE", accountId: cash.id, amount: input.ownerCashPaise ?? 0 },
      { kind: "UPI_SALE", accountId: bank?.id, amount: input.upiPaise ?? 0 },
    ];
    for (const entry of wanted) {
      const existing = await tx.moneyEntry.findFirst({ where: { closeId: close.id, kind: entry.kind } });
      if (existing) {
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
  date: dateString,
  accountId: z.string().min(1),
  amountPaise: z.number().int().min(1),
  category: z.enum(EXPENSE_CATEGORIES),
  shopId: z.string().nullable(),
  note: z.string().max(300).default(""),
});

export async function addExpense(user: CurrentUser, input: z.infer<typeof expenseInput>) {
  await getDb().moneyEntry.create({
    data: { date: toDbDate(input.date), accountId: input.accountId, amountPaise: -input.amountPaise, kind: "EXPENSE", category: input.category, shopId: input.shopId, note: input.note.trim(), createdById: user.id },
  });
}

export const transferInput = z.object({ date: dateString, fromId: z.string().min(1), toId: z.string().min(1), amountPaise: z.number().int().min(1), note: z.string().max(300).default("") });

/** Moves money between two accounts: two entries with the same group. Profit does not change. */
export async function addTransfer(user: CurrentUser, input: z.infer<typeof transferInput>) {
  if (input.fromId === input.toId) throw new MoneyError("Select two different accounts.");
  const group = randomUUID();
  const base = { date: toDbDate(input.date), kind: "TRANSFER" as const, note: input.note.trim(), transferGroup: group, createdById: user.id };
  await getDb().moneyEntry.createMany({
    data: [
      { ...base, accountId: input.fromId, amountPaise: -input.amountPaise },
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
    if (!entry || entry.reversedBy || entry.reversesId) throw new MoneyError("This entry cannot be reversed.");
    if (entry.closeId) throw new MoneyError("Change shop sales on the Close the day screen.");
    const group = entry.transferGroup ? await tx.moneyEntry.findMany({ where: { transferGroup: entry.transferGroup, reversesId: null } }) : [entry];
    const reversedGroup = entry.transferGroup ? randomUUID() : null;
    for (const original of group) {
      // A reversed supplier payment was not paid: the bill is due again.
      if (original.kind === "SUPPLIER_PAYMENT" && original.purchaseId) {
        await tx.purchase.update({ where: { id: original.purchaseId }, data: { paidPaise: { decrement: -original.amountPaise } } });
      }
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
          transferGroup: reversedGroup,
          reversesId: original.id,
          createdById: user.id,
        },
      });
    }
  });
}

export const accountInput = z.object({ name: z.string().trim().min(1).max(60), kind: z.enum(["CASH", "BANK"]), shopId: z.string().nullable() });

export async function addAccount(input: z.infer<typeof accountInput>) {
  try {
    await getDb().account.create({ data: { name: input.name, kind: input.kind, shopId: input.kind === "BANK" ? input.shopId : null } });
  } catch {
    throw new MoneyError("An account with this name is already there.");
  }
}
