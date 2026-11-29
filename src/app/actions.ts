"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { isDateString } from "@/lib/dates";
import { isLang } from "@/lib/i18n";
import { parseUnits } from "@/lib/units";
import { getDb } from "@/server/db";
import { LANG_COOKIE } from "@/server/lang";
import { REMEMBER_COOKIE, type Remembered } from "@/server/remember";
import { checkLogin } from "@/server/login";
import { priceToPaise } from "@/lib/money";
import { accountInput, addAccount, addExpense, addTransfer, closeInput, expenseInput, MoneyError, reverseEntry, saveClose, transferInput } from "@/server/money";
import { setOrdersLocked } from "@/server/orders";
import { countInput, deliverOrder, purchaseInput, saveCount, savePurchase, StockError, undoDelivery } from "@/server/stock";
import { hashPin, normalizePhone, pinProblem } from "@/server/pin";
import { endSession, requireOwner, revokeUserSessions, startSession } from "@/server/session";

export type FormState = { error?: string; ok?: boolean } | undefined;

const text = (form: FormData, name: string) => String(form.get(name) ?? "").trim();

export type LoginState = { error?: "wrong" | "locked"; at?: number } | undefined;

export async function login(_state: LoginState, form: FormData): Promise<LoginState> {
  const result = await checkLogin(text(form, "phone"), text(form, "pin"));
  // `at` makes each answer new, so the form clears the PIN again after a second wrong try.
  if ("error" in result) return { error: result.error, at: Date.now() };
  await startSession(result.userId);
  await rememberLogin(result.userId, text(form, "pin").length);
  redirect("/");
}

/**
 * Keeps who logged in on this phone (never the PIN), so the next login shows the name and asks
 * only for the PIN. It is a cookie, so the login page renders it on the server; logout keeps it.
 */
async function rememberLogin(userId: string, pinLength: number) {
  const user = await getDb().user.findUniqueOrThrow({ where: { id: userId }, select: { phone: true, name: true, shop: { select: { name: true } } } });
  const value: Remembered = { phone: user.phone, name: user.name, shopName: user.shop?.name ?? null, pinLength };
  (await cookies()).set(REMEMBER_COOKIE, JSON.stringify(value), { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 365 * 86_400 });
}

export async function logout() {
  await endSession();
  redirect("/login");
}

export async function setLanguage(form: FormData) {
  const lang = text(form, "lang");
  if (isLang(lang)) (await cookies()).set(LANG_COOKIE, lang, { path: "/", maxAge: 5 * 365 * 86_400, sameSite: "lax" });
  revalidatePath("/", "layout");
}

export async function lockOrders(form: FormData) {
  await requireOwner();
  const date = text(form, "date");
  if (!isDateString(date)) return;
  await setOrdersLocked(date, text(form, "locked") === "true");
  revalidatePath("/owner");
}

/** One tap for the morning: stop changes from workers and open the pick list. */
export async function startPacking(form: FormData) {
  await requireOwner();
  const date = text(form, "date");
  if (!isDateString(date)) return;
  await setOrdersLocked(date, true);
  revalidatePath("/owner");
  redirect(`/owner/pick?date=${date}`);
}

const MAX_PHOTO_BYTES = 300_000;

export async function saveItem(_state: FormState, form: FormData): Promise<FormState> {
  await requireOwner();
  const id = text(form, "id");
  const name = text(form, "name");
  if (!name) return { error: "Write a name." };
  const parsed = parseUnits(text(form, "units"));
  if ("error" in parsed) return { error: parsed.error };
  const localNames = [...new Set(text(form, "localNames").split(",").map((value) => value.trim()).filter(Boolean))];
  const category = text(form, "category").replace(/\s+/g, " ").slice(0, 40);
  const data = { name, localNames, category, rack: text(form, "rack").toUpperCase(), sortOrder: Number(text(form, "sortOrder")) || 0, active: form.get("active") === "on" };

  const photo = form.get("photo");
  let photoData: { photo: Uint8Array<ArrayBuffer> | null; photoType: string | null; photoVersion: { increment: number } } | undefined;
  if (photo instanceof File && photo.size > 0) {
    if (photo.size > MAX_PHOTO_BYTES || !["image/webp", "image/jpeg", "image/png"].includes(photo.type)) return { error: "The photo is too large or not an image." };
    photoData = { photo: new Uint8Array(await photo.arrayBuffer()), photoType: photo.type, photoVersion: { increment: 1 } };
  } else if (form.get("removePhoto") === "on") {
    photoData = { photo: null, photoType: null, photoVersion: { increment: 1 } };
  }

  const db = getDb();
  try {
    await db.$transaction(async (tx) => {
      const item = id ? await tx.item.update({ where: { id }, data: { ...data, ...photoData } }) : await tx.item.create({ data: { ...data, ...(photoData ? { photo: photoData.photo, photoType: photoData.photoType } : {}) } });
      const current = await tx.itemUnit.findMany({ where: { itemId: item.id }, select: { id: true, name: true, _count: { select: { orderLines: true } } } });
      for (const unit of parsed.units) {
        await tx.itemUnit.upsert({ where: { itemId_name: { itemId: item.id, name: unit.name } }, create: { itemId: item.id, ...unit }, update: { factor: unit.factor } });
      }
      const removed = current.filter((unit) => !parsed.units.some((next) => next.name === unit.name));
      const used = removed.find((unit) => unit._count.orderLines > 0);
      if (used) throw new Error(`The unit "${used.name}" is in old orders. Keep it in the list.`);
      if (removed.length) await tx.itemUnit.deleteMany({ where: { id: { in: removed.map((unit) => unit.id) } } });
    });
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Could not save." };
  }
  revalidatePath("/owner/items");
  redirect("/owner/items");
}

export async function saveShop(_state: FormState, form: FormData): Promise<FormState> {
  await requireOwner();
  const id = text(form, "id");
  const name = text(form, "name");
  const kind = text(form, "kind") === "KIRANA" ? "KIRANA" : "PAAN";
  if (!name) return { error: "Write a shop name." };
  const code = text(form, "code").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4);
  const data = { name, code, kind, sortOrder: Number(text(form, "sortOrder")) || 0, active: id ? form.get("active") === "on" : true } as const;
  try {
    if (id) await getDb().shop.update({ where: { id }, data });
    else await getDb().shop.create({ data });
  } catch {
    return { error: "A shop with this name is already there." };
  }
  revalidatePath("/owner", "layout");
  return { ok: true };
}

export async function savePerson(_state: FormState, form: FormData): Promise<FormState> {
  await requireOwner();
  const role = text(form, "role") === "OWNER" ? "OWNER" : "WORKER";
  const name = text(form, "name");
  const phone = normalizePhone(text(form, "phone"));
  const pin = text(form, "pin");
  const shopId = role === "WORKER" ? text(form, "shopId") : "";
  if (!name) return { error: "Write a name." };
  if (!phone) return { error: "Write a 10-digit phone number." };
  const problem = pinProblem(pin, role);
  if (problem) return { error: problem };
  if (role === "WORKER" && !shopId) return { error: "Select a shop for the worker." };
  try {
    await getDb().user.create({ data: { name, phone, role, shopId: shopId || null, pinHash: await hashPin(pin) } });
  } catch {
    return { error: "This phone number is already there." };
  }
  revalidatePath("/owner/shops");
  return { ok: true };
}

export async function setPersonPin(_state: FormState, form: FormData): Promise<FormState> {
  await requireOwner();
  const id = text(form, "id");
  const user = await getDb().user.findUnique({ where: { id } });
  if (!user) return { error: "This person is not there." };
  const pin = text(form, "pin");
  const problem = pinProblem(pin, user.role);
  if (problem) return { error: problem };
  await getDb().user.update({ where: { id }, data: { pinHash: await hashPin(pin), failedLogins: 0, lockedUntil: null } });
  await revokeUserSessions(id);
  return { ok: true };
}

export async function setPersonActive(form: FormData) {
  const owner = await requireOwner();
  const id = text(form, "id");
  const active = text(form, "active") === "true";
  // An owner cannot stop their own access, so there is always one owner who can log in.
  if (id === owner.id && !active) return;
  await getDb().user.update({ where: { id }, data: { active } });
  if (!active) await revokeUserSessions(id);
  revalidatePath("/owner/shops");
}

// ---------- Stock ----------

const MAX_BILL_PHOTO_BYTES = 1_500_000;

function parseJson(form: FormData) {
  try {
    return JSON.parse(String(form.get("payload") ?? "null")) as unknown;
  } catch {
    return null;
  }
}

const firstIssue = (error: { issues: { message: string }[] }) => error.issues[0]?.message ?? "Check the form.";

export async function savePurchaseAction(_state: FormState, form: FormData): Promise<FormState> {
  const user = await requireOwner();
  const parsed = purchaseInput.safeParse(parseJson(form));
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  const photo = form.get("photo");
  let photoData: { data: Uint8Array<ArrayBuffer>; type: string } | undefined;
  if (photo instanceof File && photo.size > 0) {
    if (photo.size > MAX_BILL_PHOTO_BYTES || !["image/webp", "image/jpeg", "image/png"].includes(photo.type)) return { error: "The bill photo is too large or not an image." };
    photoData = { data: new Uint8Array(await photo.arrayBuffer()), type: photo.type };
  }
  try {
    await savePurchase(user, parsed.data, photoData);
  } catch (error) {
    if (error instanceof StockError) return { error: error.message };
    throw error;
  }
  revalidatePath("/owner", "layout");
  redirect("/owner/items?saved=purchase");
}

export async function saveCountAction(_state: FormState, form: FormData): Promise<FormState> {
  const user = await requireOwner();
  const parsed = countInput.safeParse(parseJson(form));
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  await saveCount(user, parsed.data);
  revalidatePath("/owner", "layout");
  redirect("/owner/items?saved=count");
}

export async function deliverAction(form: FormData) {
  const user = await requireOwner();
  await deliverOrder(user, text(form, "orderId"));
  revalidatePath("/owner", "layout");
}

export async function undoDeliverAction(form: FormData) {
  const user = await requireOwner();
  await undoDelivery(user, text(form, "orderId"));
  revalidatePath("/owner", "layout");
}

// ---------- Money ----------

/** Reads a money field. Empty is null; a bad value is "invalid". */
const moneyField = (form: FormData, name: string) => priceToPaise(text(form, name));

export async function saveCloseAction(_state: FormState, form: FormData): Promise<FormState> {
  const user = await requireOwner();
  const ownerCashPaise = moneyField(form, "ownerCash");
  const upiPaise = moneyField(form, "upi");
  if (ownerCashPaise === "invalid" || upiPaise === "invalid") return { error: "Write amounts in rupees, for example 4250 or 4250.50." };
  const parsed = closeInput.safeParse({ shopId: text(form, "shopId"), salesDate: text(form, "salesDate"), ownerCashPaise, upiPaise });
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  try {
    await saveClose(user, parsed.data);
  } catch (error) {
    if (error instanceof MoneyError) return { error: error.message };
    throw error;
  }
  revalidatePath("/owner/money", "layout");
  return { ok: true };
}

export async function addExpenseAction(_state: FormState, form: FormData): Promise<FormState> {
  const user = await requireOwner();
  const amountPaise = moneyField(form, "amount");
  if (amountPaise === null || amountPaise === "invalid") return { error: "Write the amount in rupees." };
  const parsed = expenseInput.safeParse({ date: text(form, "date"), accountId: text(form, "accountId"), amountPaise, category: text(form, "category"), shopId: text(form, "shopId") || null, note: text(form, "note") });
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  await addExpense(user, parsed.data);
  revalidatePath("/owner/money", "layout");
  redirect("/owner/money?saved=expense");
}

export async function addTransferAction(_state: FormState, form: FormData): Promise<FormState> {
  const user = await requireOwner();
  const amountPaise = moneyField(form, "amount");
  if (amountPaise === null || amountPaise === "invalid") return { error: "Write the amount in rupees." };
  const parsed = transferInput.safeParse({ date: text(form, "date"), fromId: text(form, "fromId"), toId: text(form, "toId"), amountPaise, note: text(form, "note") });
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  try {
    await addTransfer(user, parsed.data);
  } catch (error) {
    if (error instanceof MoneyError) return { error: error.message };
    throw error;
  }
  revalidatePath("/owner/money", "layout");
  redirect("/owner/money?saved=transfer");
}

export async function reverseEntryAction(_state: FormState, form: FormData): Promise<FormState> {
  const user = await requireOwner();
  try {
    await reverseEntry(user, text(form, "entryId"));
  } catch (error) {
    if (error instanceof MoneyError) return { error: error.message };
    throw error;
  }
  revalidatePath("/owner/money", "layout");
  return { ok: true };
}

export async function addAccountAction(_state: FormState, form: FormData): Promise<FormState> {
  await requireOwner();
  const parsed = accountInput.safeParse({ name: text(form, "name"), kind: text(form, "kind"), shopId: text(form, "shopId") || null });
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  try {
    await addAccount(parsed.data);
  } catch (error) {
    if (error instanceof MoneyError) return { error: error.message };
    throw error;
  }
  revalidatePath("/owner/money", "layout");
  return { ok: true };
}
