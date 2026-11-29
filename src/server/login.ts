import { getDb } from "./db";
import { hashPin, normalizePhone, verifyPin } from "./pin";

const MAX_FAILURES = 5;
const LOCK_MINUTES = 15;
let dummyHash: Promise<string> | undefined;

export type LoginResult = { userId: string } | { error: "wrong" | "locked" };

/**
 * A short PIN is safe only with a limit on wrong tries. The limit is in the database,
 * because Vercel runs many short-lived servers that share no memory.
 */
export async function checkLogin(phoneInput: string, pin: string, now = new Date()): Promise<LoginResult> {
  const phone = normalizePhone(phoneInput);
  const db = getDb();
  const user = phone ? await db.user.findUnique({ where: { phone } }) : null;
  if (!user || !user.active) {
    // Same work as a real check, so the response time does not show which phones exist.
    dummyHash ??= hashPin("000000");
    await verifyPin(pin, await dummyHash);
    return { error: "wrong" };
  }
  if (user.lockedUntil && user.lockedUntil > now) return { error: "locked" };
  if (await verifyPin(pin, user.pinHash)) {
    await db.user.update({ where: { id: user.id }, data: { failedLogins: 0, lockedUntil: null } });
    return { userId: user.id };
  }
  // An atomic increment, so parallel wrong tries cannot skip the limit.
  const updated = await db.user.update({ where: { id: user.id }, data: { failedLogins: { increment: 1 } }, select: { failedLogins: true } });
  if (updated.failedLogins >= MAX_FAILURES) {
    await db.user.update({ where: { id: user.id }, data: { failedLogins: 0, lockedUntil: new Date(now.getTime() + LOCK_MINUTES * 60_000) } });
    return { error: "locked" };
  }
  return { error: "wrong" };
}
