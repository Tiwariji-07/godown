import { z } from "zod";
import { deliveryDateFor, salesDateFor, toDbDate } from "@/lib/dates";
import { AppError } from "@/lib/errors";
import { getDb } from "./db";
import type { CurrentUser } from "./session";

/**
 * Customer credit (khata) of a shop. Repayments are already inside the cash and UPI that the shop
 * counts, so they are never money entries; only the khata keeps them.
 */

/** The sales day for an entry made now: the same rule as the worker's cash count. */
export const khataSalesDate = (now = new Date()) => salesDateFor(deliveryDateFor(now));

/** + for what the customer owes more, − for what they paid. A correcting entry counts the other way. */
export const signedAmount = (entry: { kind: "CREDIT" | "REPAYMENT" | "OPENING"; amountPaise: number; reversesId: string | null }) =>
  (entry.kind === "REPAYMENT" ? -entry.amountPaise : entry.amountPaise) * (entry.reversesId ? -1 : 1);

function checkShop(user: CurrentUser, shopId: string) {
  if (user.role === "WORKER" && user.shopId !== shopId) throw new AppError("notYourShop");
}

export const customerInput = z.object({ shopId: z.string().min(1), name: z.string().trim().min(1).max(60), phone: z.string().trim().max(20).default("") });

export async function addCustomer(user: CurrentUser, input: z.infer<typeof customerInput>) {
  checkShop(user, input.shopId);
  try {
    return await getDb().customer.create({ data: input });
  } catch {
    throw new AppError("customerExists");
  }
}

export const khataInput = z.object({
  requestId: z.string().min(8).max(64),
  customerId: z.string().min(1),
  kind: z.enum(["CREDIT", "REPAYMENT", "OPENING"]),
  amountPaise: z.number().int().min(1).max(100_000_000),
  mode: z.enum(["CASH", "UPI"]).nullable(),
  note: z.string().max(200).default(""),
});

export async function addKhataEntry(user: CurrentUser, input: z.infer<typeof khataInput>, now = new Date()) {
  const db = getDb();
  const customer = await db.customer.findUnique({ where: { id: input.customerId } });
  if (!customer) throw new AppError("notFound");
  checkShop(user, customer.shopId);
  if (await db.khataEntry.findUnique({ where: { requestId: input.requestId } })) return;
  await db.khataEntry.create({
    data: {
      requestId: input.requestId,
      customerId: customer.id,
      shopId: customer.shopId,
      salesDate: toDbDate(khataSalesDate(now)),
      kind: input.kind,
      amountPaise: input.amountPaise,
      mode: input.kind === "REPAYMENT" ? (input.mode ?? "CASH") : null,
      note: input.note.trim(),
      createdById: user.id,
    },
  });
}

/** Fixes a wrong khata entry with a correcting entry on the same sales day as today. */
export async function reverseKhataEntry(user: CurrentUser, entryId: string, now = new Date()) {
  const db = getDb();
  await db.$transaction(async (tx) => {
    const entry = await tx.khataEntry.findUnique({ where: { id: entryId }, include: { reversedBy: true } });
    if (!entry) throw new AppError("notFound");
    checkShop(user, entry.shopId);
    if (entry.reversesId || entry.reversedBy) throw new AppError("alreadyReversed");
    await tx.khataEntry.create({
      data: { customerId: entry.customerId, shopId: entry.shopId, salesDate: toDbDate(khataSalesDate(now)), kind: entry.kind, amountPaise: entry.amountPaise, mode: entry.mode, reversesId: entry.id, createdById: user.id },
    });
  });
}

/** Customers of a shop (or of all shops) with what each owes and the date of their oldest open credit. */
export async function customerBalances(shopId?: string) {
  const customers = await getDb().customer.findMany({
    where: shopId ? { shopId } : undefined,
    orderBy: { name: "asc" },
    select: { id: true, name: true, phone: true, shopId: true, active: true, shop: { select: { name: true } }, entries: { orderBy: { createdAt: "asc" }, select: { id: true, kind: true, amountPaise: true, reversesId: true, salesDate: true } } },
  });
  return customers.map((customer) => {
    const balancePaise = customer.entries.reduce((sum, entry) => sum + signedAmount(entry), 0);
    // A cancelled entry and its correcting entry cancel out, so neither one counts as a payment or a credit.
    const reversed = new Set(customer.entries.map((entry) => entry.reversesId).filter(Boolean));
    const live = customer.entries.filter((entry) => !entry.reversesId && !reversed.has(entry.id));
    // The oldest credit that is not yet paid: walk the entries and use repayments on the oldest credit first.
    let paid = live.filter((entry) => signedAmount(entry) < 0).reduce((sum, entry) => sum - signedAmount(entry), 0);
    let oldestOpen: Date | null = null;
    for (const entry of live) {
      const amount = signedAmount(entry);
      if (amount <= 0) continue;
      if (paid >= amount) paid -= amount;
      else {
        oldestOpen = entry.salesDate;
        break;
      }
    }
    return { id: customer.id, name: customer.name, phone: customer.phone, shopId: customer.shopId, shopName: customer.shop.name, active: customer.active, balancePaise, oldestOpen: balancePaise > 0 ? oldestOpen : null };
  });
}
