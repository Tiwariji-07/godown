import { createHash, randomBytes } from "node:crypto";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "./db";

const COOKIE = "godown_session";
/** Workers use the app every night. A long session means they almost never type the PIN again. */
const LIFETIME_DAYS = 90;

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
const cookieOptions = () => ({ httpOnly: true, sameSite: "lax" as const, secure: process.env.NODE_ENV === "production", path: "/" });

export type CurrentUser = { id: string; name: string; phone: string; role: "OWNER" | "WORKER"; shopId: string | null; shopName: string | null };

/** Cached for one request: the layout and the page share one database lookup. */
export const currentUser = cache(async function currentUser(): Promise<CurrentUser | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const session = await getDb().session.findUnique({
    where: { tokenHash: hashToken(token) },
    select: { expiresAt: true, revokedAt: true, user: { select: { id: true, name: true, phone: true, role: true, active: true, shopId: true, shop: { select: { name: true, active: true } } } } },
  });
  if (!session || session.revokedAt || session.expiresAt <= new Date() || !session.user.active) return null;
  const { user } = session;
  if (user.role === "WORKER" && (!user.shopId || !user.shop?.active)) return null;
  return { id: user.id, name: user.name, phone: user.phone, role: user.role, shopId: user.shopId, shopName: user.shop?.name ?? null };
});

export async function requireUser() {
  const user = await currentUser();
  if (!user) redirect("/login");
  return user;
}

export async function requireOwner() {
  const user = await requireUser();
  if (user.role !== "OWNER") redirect("/");
  return user;
}

export async function requireWorker() {
  const user = await requireUser();
  if (user.role !== "WORKER" || !user.shopId) redirect("/");
  return user as CurrentUser & { shopId: string; shopName: string };
}

export async function startSession(userId: string) {
  const token = randomBytes(32).toString("base64url");
  const db = getDb();
  // Old sessions of this user are of no use. Remove them so the table stays small.
  await db.session.deleteMany({ where: { userId, OR: [{ expiresAt: { lt: new Date() } }, { revokedAt: { not: null } }] } });
  await db.session.create({ data: { tokenHash: hashToken(token), userId, expiresAt: new Date(Date.now() + LIFETIME_DAYS * 86_400_000) } });
  (await cookies()).set(COOKIE, token, { ...cookieOptions(), maxAge: LIFETIME_DAYS * 86_400 });
}

export async function endSession() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) await getDb().session.updateMany({ where: { tokenHash: hashToken(token), revokedAt: null }, data: { revokedAt: new Date() } });
  jar.set(COOKIE, "", { ...cookieOptions(), maxAge: 0 });
}

/** Logs a user out on all phones, for example after a PIN reset or when a worker leaves. */
export const revokeUserSessions = (userId: string) => getDb().session.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
