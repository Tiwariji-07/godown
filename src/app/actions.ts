"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { isDateString } from "@/lib/dates";
import { AppError, type ErrorCode } from "@/lib/errors";
import { isLang } from "@/lib/i18n";
import { parseUnits } from "@/lib/units";
import { getDb } from "@/server/db";
import { getDict, LANG_COOKIE } from "@/server/lang";
import { REMEMBER_COOKIE, type Remembered } from "@/server/remember";
import { checkLogin } from "@/server/login";
import { priceToPaise } from "@/lib/money";
import { customerInput, addCustomer, addKhataEntry, khataInput, reverseKhataEntry } from "@/server/khata";
import { accountEditInput, accountInput, addAccount, addExpense, addOpeningBalance, addOtherIncome, addTransfer, closeInput, editAccount, editSupplier, expenseInput, incomeInput, openingInput, partyPaymentInput, paySupplier, receiveFromBuyer, reverseEntry, saveClose, supplierEditInput, transferInput } from "@/server/money";
import { addBuyer, addBuyerOpening, buyerInput, editBuyer, reverseSale, saleInput, saveSale, setBuyerPrice } from "@/server/sales";
import { setOrdersLocked } from "@/server/orders";
import { countInput, deliverOrder, purchaseInput, reverseCount, reversePurchase, saveCount, savePurchase, setPacked, undoDelivery } from "@/server/stock";
import { hashPin, normalizePhone, pinProblem } from "@/server/pin";
import { endSession, requireOwner, requireUser, revokeUserSessions, startSession } from "@/server/session";

export type FormState = { error?: string; ok?: boolean } | undefined;

const text = (form: FormData, name: string) => String(form.get(name) ?? "").trim();

/** The text for an error code, in the language of the person. */
async function fail(code: ErrorCode, detail?: string): Promise<FormState> {
  const { t } = await getDict();
  return { error: detail ? `${t.errors[code]} ${detail}` : t.errors[code] };
}

/** Runs a change and turns an AppError into a message for the form. Other errors (and redirects) pass through. */
async function attempt(change: () => Promise<unknown>): Promise<FormState | undefined> {
  try {
    await change();
    return undefined;
  } catch (error) {
    if (error instanceof AppError) return fail(error.code, error.detail);
    throw error;
  }
}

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
  if (!name) return fail("nameRequired");
  const parsed = parseUnits(text(form, "units"));
  if ("error" in parsed) return fail("unitsInvalid");
  const localNames = [...new Set(text(form, "localNames").split(",").map((value) => value.trim()).filter(Boolean))];
  // "Buy more below": a number in one of the item's units, saved in base units.
  const reorderNumber = text(form, "reorder");
  const reorderUnit = parsed.units.find((unit) => unit.name === text(form, "reorderUnit").toLowerCase()) ?? parsed.units[parsed.units.length - 1];
  const reorderBase = /^\d{1,6}$/.test(reorderNumber) ? Number(reorderNumber) * reorderUnit.factor : null;
  const category = text(form, "category").replace(/\s+/g, " ").slice(0, 40);
  const data = { name, localNames, category, reorderBase, rack: text(form, "rack").toUpperCase(), sortOrder: Number(text(form, "sortOrder")) || 0, active: form.get("active") === "on" };

  const photo = form.get("photo");
  let photoData: { photo: Uint8Array<ArrayBuffer> | null; photoType: string | null; photoVersion: { increment: number } } | undefined;
  if (photo instanceof File && photo.size > 0) {
    if (photo.size > MAX_PHOTO_BYTES || !["image/webp", "image/jpeg", "image/png"].includes(photo.type)) return fail("photoTooLarge");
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
      if (used) throw new AppError("unitInUse", used.name);
      if (removed.length) await tx.itemUnit.deleteMany({ where: { id: { in: removed.map((unit) => unit.id) } } });
    });
  } catch (error) {
    if (error instanceof AppError) return fail(error.code, error.detail);
    throw error;
  }
  revalidatePath("/owner/items");
  redirect("/owner/items");
}

export async function saveShop(_state: FormState, form: FormData): Promise<FormState> {
  await requireOwner();
  const id = text(form, "id");
  const name = text(form, "name");
  const kind = text(form, "kind") === "KIRANA" ? "KIRANA" : "PAAN";
  if (!name) return fail("shopNameRequired");
  const code = text(form, "code").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4);
  const data = { name, code, kind, sortOrder: Number(text(form, "sortOrder")) || 0, active: id ? form.get("active") === "on" : true } as const;
  try {
    if (id) await getDb().shop.update({ where: { id }, data });
    else await getDb().shop.create({ data });
  } catch {
    return fail("shopExists");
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
  if (!name) return fail("nameRequired");
  if (!phone) return fail("phoneInvalid");
  if (pinProblem(pin, role)) return fail(role === "OWNER" ? "pinOwner" : "pinWorker");
  if (role === "WORKER" && !shopId) return fail("selectShop");
  try {
    await getDb().user.create({ data: { name, phone, role, shopId: shopId || null, pinHash: await hashPin(pin) } });
  } catch {
    return fail("phoneExists");
  }
  revalidatePath("/owner/shops");
  return { ok: true };
}

export async function setPersonPin(_state: FormState, form: FormData): Promise<FormState> {
  await requireOwner();
  const id = text(form, "id");
  const user = await getDb().user.findUnique({ where: { id } });
  if (!user) return fail("personMissing");
  const pin = text(form, "pin");
  if (pinProblem(pin, user.role)) return fail(user.role === "OWNER" ? "pinOwner" : "pinWorker");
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

/** Reads a money field. Empty is null; a bad value is "invalid". */
const moneyField = (form: FormData, name: string) => priceToPaise(text(form, name));

async function billPhoto(form: FormData): Promise<{ data: Uint8Array<ArrayBuffer>; type: string } | "tooLarge" | undefined> {
  const photo = form.get("photo");
  if (!(photo instanceof File) || photo.size === 0) return undefined;
  if (photo.size > MAX_BILL_PHOTO_BYTES || !["image/webp", "image/jpeg", "image/png"].includes(photo.type)) return "tooLarge";
  return { data: new Uint8Array(await photo.arrayBuffer()), type: photo.type };
}

export async function savePurchaseAction(_state: FormState, form: FormData): Promise<FormState> {
  const user = await requireOwner();
  const parsed = purchaseInput.safeParse(parseJson(form));
  if (!parsed.success) return fail("checkForm");
  const photo = await billPhoto(form);
  if (photo === "tooLarge") return fail("photoTooLarge");
  const problem = await attempt(() => savePurchase(user, parsed.data, photo));
  if (problem) return problem;
  revalidatePath("/owner", "layout");
  redirect(parsed.data.kind === "GODOWN" ? "/owner/items?saved=purchase" : "/owner/money/dues?saved=bill");
}

export async function reversePurchaseAction(_state: FormState, form: FormData): Promise<FormState> {
  const user = await requireOwner();
  const problem = await attempt(() => reversePurchase(user, text(form, "id")));
  if (problem) return problem;
  revalidatePath("/owner", "layout");
  return { ok: true };
}

export async function saveCountAction(_state: FormState, form: FormData): Promise<FormState> {
  const user = await requireOwner();
  const parsed = countInput.safeParse(parseJson(form));
  if (!parsed.success) return fail("checkForm");
  await saveCount(user, parsed.data);
  revalidatePath("/owner", "layout");
  redirect("/owner/items?saved=count");
}

export async function reverseCountAction(_state: FormState, form: FormData): Promise<FormState> {
  const user = await requireOwner();
  const problem = await attempt(() => reverseCount(user, text(form, "id")));
  if (problem) return problem;
  revalidatePath("/owner", "layout");
  return { ok: true };
}

export type PackState = { error?: string; version?: number; lineId?: string; at?: number } | undefined;

/** Sets the packed quantity of one line. The answer carries the new version, or the reason it was refused. */
export async function setPackedAction(lineId: string, packedQuantity: number | null, version: number): Promise<PackState> {
  await requireOwner();
  try {
    const next = await setPacked(lineId, packedQuantity, version);
    revalidatePath("/owner/pick");
    return { version: next, lineId };
  } catch (error) {
    if (error instanceof AppError) {
      revalidatePath("/owner/pick");
      return { error: (await fail(error.code))?.error, lineId, at: Date.now() };
    }
    throw error;
  }
}

export async function deliverAction(_state: FormState, form: FormData): Promise<FormState> {
  const user = await requireOwner();
  const problem = await attempt(() => deliverOrder(user, text(form, "orderId")));
  revalidatePath("/owner", "layout");
  return problem ?? { ok: true };
}

export async function undoDeliverAction(_state: FormState, form: FormData): Promise<FormState> {
  const user = await requireOwner();
  const problem = await attempt(() => undoDelivery(user, text(form, "orderId")));
  if (problem) return problem;
  revalidatePath("/owner", "layout");
  return { ok: true };
}

// ---------- Money ----------

export async function saveCloseAction(_state: FormState, form: FormData): Promise<FormState> {
  const user = await requireOwner();
  const ownerCashPaise = moneyField(form, "ownerCash");
  const upiPaise = moneyField(form, "upi");
  if (ownerCashPaise === "invalid" || upiPaise === "invalid") return fail("amountInvalid");
  const parsed = closeInput.safeParse({ shopId: text(form, "shopId"), salesDate: text(form, "salesDate"), ownerCashPaise, upiPaise });
  if (!parsed.success) return fail("checkForm");
  const problem = await attempt(() => saveClose(user, parsed.data));
  if (problem) return problem;
  revalidatePath("/owner/money", "layout");
  return { ok: true };
}

/** Amount, request ID and the common fields of a money form. */
function moneyForm(form: FormData) {
  const amountPaise = moneyField(form, "amount");
  return { amountPaise: amountPaise === "invalid" ? null : amountPaise, requestId: text(form, "requestId"), date: text(form, "date"), accountId: text(form, "accountId"), note: text(form, "note") };
}

export async function addExpenseAction(_state: FormState, form: FormData): Promise<FormState> {
  const user = await requireOwner();
  const base = moneyForm(form);
  if (!base.amountPaise) return fail("amountInvalid");
  const parsed = expenseInput.safeParse({ ...base, category: text(form, "category"), shopId: text(form, "shopId") || null });
  if (!parsed.success) return fail("checkForm");
  await addExpense(user, parsed.data);
  revalidatePath("/owner/money", "layout");
  redirect("/owner/money?saved=expense");
}

export async function addIncomeAction(_state: FormState, form: FormData): Promise<FormState> {
  const user = await requireOwner();
  const base = moneyForm(form);
  if (!base.amountPaise) return fail("amountInvalid");
  const parsed = incomeInput.safeParse({ ...base, shopId: text(form, "shopId") || null });
  if (!parsed.success) return fail("checkForm");
  await addOtherIncome(user, parsed.data);
  revalidatePath("/owner/money", "layout");
  redirect("/owner/money?saved=income");
}

export async function addTransferAction(_state: FormState, form: FormData): Promise<FormState> {
  const user = await requireOwner();
  const base = moneyForm(form);
  if (!base.amountPaise) return fail("amountInvalid");
  const parsed = transferInput.safeParse({ ...base, fromId: text(form, "fromId"), toId: text(form, "toId") });
  if (!parsed.success) return fail("checkForm");
  const problem = await attempt(() => addTransfer(user, parsed.data));
  if (problem) return problem;
  revalidatePath("/owner/money", "layout");
  redirect("/owner/money?saved=transfer");
}

export async function reverseEntryAction(_state: FormState, form: FormData): Promise<FormState> {
  const user = await requireOwner();
  const problem = await attempt(() => reverseEntry(user, text(form, "entryId")));
  if (problem) return problem;
  revalidatePath("/owner", "layout");
  return { ok: true };
}

export async function addAccountAction(_state: FormState, form: FormData): Promise<FormState> {
  await requireOwner();
  const parsed = accountInput.safeParse({ name: text(form, "name"), kind: text(form, "kind"), shopId: text(form, "shopId") || null });
  if (!parsed.success) return fail("checkForm");
  const problem = await attempt(() => addAccount(parsed.data));
  if (problem) return problem;
  revalidatePath("/owner/money", "layout");
  return { ok: true };
}

export async function editAccountAction(_state: FormState, form: FormData): Promise<FormState> {
  await requireOwner();
  const parsed = accountEditInput.safeParse({ id: text(form, "id"), name: text(form, "name"), shopId: text(form, "shopId") || null, active: form.get("active") === "on" });
  if (!parsed.success) return fail("checkForm");
  const problem = await attempt(() => editAccount(parsed.data));
  if (problem) return problem;
  revalidatePath("/owner/money", "layout");
  return { ok: true };
}

export async function openingBalanceAction(_state: FormState, form: FormData): Promise<FormState> {
  const user = await requireOwner();
  const amountPaise = moneyField(form, "amount");
  if (amountPaise === null || amountPaise === "invalid") return fail("amountInvalid");
  const negative = form.get("negative") === "on";
  const parsed = openingInput.safeParse({ requestId: text(form, "requestId"), accountId: text(form, "accountId"), amountPaise: negative ? -amountPaise : amountPaise, date: text(form, "date") });
  if (!parsed.success) return fail("checkForm");
  await addOpeningBalance(user, parsed.data);
  revalidatePath("/owner/money", "layout");
  return { ok: true };
}

export async function editSupplierAction(_state: FormState, form: FormData): Promise<FormState> {
  await requireOwner();
  const parsed = supplierEditInput.safeParse({ id: text(form, "id"), name: text(form, "name"), phone: text(form, "phone"), active: form.get("active") === "on" });
  if (!parsed.success) return fail("checkForm");
  const problem = await attempt(() => editSupplier(parsed.data));
  if (problem) return problem;
  revalidatePath("/owner/money", "layout");
  return { ok: true };
}

export async function paySupplierAction(_state: FormState, form: FormData): Promise<FormState> {
  const user = await requireOwner();
  const base = moneyForm(form);
  if (!base.amountPaise) return fail("amountInvalid");
  const parsed = partyPaymentInput.safeParse({ ...base, partyId: text(form, "partyId") });
  if (!parsed.success) return fail("checkForm");
  const problem = await attempt(() => paySupplier(user, parsed.data));
  if (problem) return problem;
  revalidatePath("/owner", "layout");
  return { ok: true };
}

// ---------- Outside buyers ----------

export async function addBuyerAction(_state: FormState, form: FormData): Promise<FormState> {
  await requireOwner();
  const parsed = buyerInput.safeParse({ name: text(form, "name"), phone: text(form, "phone"), marginBps: Math.round(Number(text(form, "margin") || "0") * 100) });
  if (!parsed.success) return fail("checkForm");
  let id = "";
  const problem = await attempt(async () => {
    id = (await addBuyer(parsed.data)).id;
  });
  if (problem) return problem;
  revalidatePath("/owner/buyers");
  redirect(`/owner/buyers/${id}`);
}

export async function editBuyerAction(_state: FormState, form: FormData): Promise<FormState> {
  await requireOwner();
  const parsed = buyerInput.safeParse({ name: text(form, "name"), phone: text(form, "phone"), marginBps: Math.round(Number(text(form, "margin") || "0") * 100) });
  if (!parsed.success) return fail("checkForm");
  const problem = await attempt(() => editBuyer(text(form, "id"), { ...parsed.data, active: form.get("active") === "on" }));
  if (problem) return problem;
  revalidatePath("/owner/buyers", "layout");
  return { ok: true };
}

export async function setBuyerPriceAction(_state: FormState, form: FormData): Promise<FormState> {
  await requireOwner();
  const price = moneyField(form, "price");
  if (price === "invalid") return fail("amountInvalid");
  const [itemId, unitId] = text(form, "itemUnit").split(":");
  if (!itemId || !unitId) return fail("checkForm");
  await setBuyerPrice(text(form, "buyerId"), itemId, unitId, price);
  revalidatePath("/owner/buyers", "layout");
  return { ok: true };
}

export async function saveSaleAction(_state: FormState, form: FormData): Promise<FormState> {
  const user = await requireOwner();
  const parsed = saleInput.safeParse(parseJson(form));
  if (!parsed.success) return fail("checkForm");
  const problem = await attempt(() => saveSale(user, parsed.data));
  if (problem) return problem;
  revalidatePath("/owner", "layout");
  redirect(`/owner/buyers/${parsed.data.buyerId}?saved=sale`);
}

export async function reverseSaleAction(_state: FormState, form: FormData): Promise<FormState> {
  const user = await requireOwner();
  const problem = await attempt(() => reverseSale(user, text(form, "id")));
  if (problem) return problem;
  revalidatePath("/owner", "layout");
  return { ok: true };
}

export async function receiveFromBuyerAction(_state: FormState, form: FormData): Promise<FormState> {
  const user = await requireOwner();
  const base = moneyForm(form);
  if (!base.amountPaise) return fail("amountInvalid");
  const parsed = partyPaymentInput.safeParse({ ...base, partyId: text(form, "partyId") });
  if (!parsed.success) return fail("checkForm");
  const problem = await attempt(() => receiveFromBuyer(user, parsed.data));
  if (problem) return problem;
  revalidatePath("/owner", "layout");
  return { ok: true };
}

export async function buyerOpeningAction(_state: FormState, form: FormData): Promise<FormState> {
  const user = await requireOwner();
  const base = moneyForm(form);
  if (!base.amountPaise) return fail("amountInvalid");
  await addBuyerOpening(user, { requestId: base.requestId, buyerId: text(form, "partyId"), date: base.date, amountPaise: base.amountPaise });
  revalidatePath("/owner", "layout");
  return { ok: true };
}

// ---------- Khata (workers and owners) ----------

export async function addCustomerAction(_state: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser();
  const shopId = user.role === "WORKER" ? (user.shopId ?? "") : text(form, "shopId");
  const parsed = customerInput.safeParse({ shopId, name: text(form, "name"), phone: text(form, "phone") });
  if (!parsed.success) return fail("nameRequired");
  let id = "";
  const problem = await attempt(async () => {
    id = (await addCustomer(user, parsed.data)).id;
  });
  if (problem) return problem;
  revalidatePath("/shop/khata", "layout");
  redirect(user.role === "WORKER" ? `/shop/khata/${id}` : `/owner/money/dues?tab=customers`);
}

export async function addKhataAction(_state: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser();
  const amountPaise = moneyField(form, "amount");
  if (!amountPaise || amountPaise === "invalid") return fail("amountInvalid");
  const parsed = khataInput.safeParse({ requestId: text(form, "requestId"), customerId: text(form, "customerId"), kind: text(form, "kind"), amountPaise, mode: text(form, "mode") || null, note: text(form, "note") });
  if (!parsed.success) return fail("checkForm");
  const problem = await attempt(() => addKhataEntry(user, parsed.data));
  if (problem) return problem;
  revalidatePath("/shop/khata", "layout");
  revalidatePath("/owner/money/dues");
  return { ok: true };
}

export async function reverseKhataAction(_state: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser();
  const problem = await attempt(() => reverseKhataEntry(user, text(form, "entryId")));
  if (problem) return problem;
  revalidatePath("/shop/khata", "layout");
  revalidatePath("/owner/money/dues");
  return { ok: true };
}

export async function applyUpiImportAction(_state: FormState, form: FormData): Promise<FormState> {
  const user = await requireOwner();
  const rows = parseJson(form);
  const accountId = text(form, "accountId");
  if (!Array.isArray(rows) || rows.length === 0) return fail("csvInvalid");
  const db = getDb();
  const account = await db.account.findUnique({ where: { id: accountId } });
  if (!account?.shopId || account.kind !== "BANK") return fail("noBankForShop");
  for (const row of rows as { date: string; amountPaise: number }[]) {
    // No cash value: saveClose keeps the cash count it reads under its lock.
    const parsed = closeInput.safeParse({ shopId: account.shopId, salesDate: row.date, upiPaise: row.amountPaise, bankAccountId: account.id });
    if (!parsed.success) return fail("csvInvalid");
    // Setting the day's UPI total (not adding to it) means a second import of the same file changes nothing.
    await saveClose(user, parsed.data);
  }
  revalidatePath("/owner/money", "layout");
  redirect("/owner/money?saved=import");
}

export type BillReadState = { error?: string; bill?: import("@/server/bill-reader").ReadBill } | undefined;

/** Reads a bill photo into draft lines. Owner only, one photo, and only when the feature is on. */
export async function readBillAction(form: FormData): Promise<BillReadState> {
  await requireOwner();
  const { billReaderEnabled, readBill } = await import("@/server/bill-reader");
  if (!billReaderEnabled()) return { error: (await fail("aiUnavailable"))?.error };
  const photo = await billPhoto(form);
  if (!photo) return { error: (await fail("checkForm"))?.error };
  if (photo === "tooLarge") return { error: (await fail("photoTooLarge"))?.error };
  try {
    return { bill: await readBill(photo.data, photo.type) };
  } catch {
    return { error: (await fail("aiFailed"))?.error };
  }
}
