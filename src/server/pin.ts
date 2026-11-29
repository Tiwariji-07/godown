import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

const KEY_LENGTH = 32;
const COST = 16384;

/** Workers use 4 to 6 digits. Owners must use 6 digits, because an owner login can see all money. */
export function pinProblem(pin: string, role: "OWNER" | "WORKER"): string | null {
  if (role === "OWNER" && !/^\d{6}$/.test(pin)) return "An owner PIN must have 6 digits.";
  if (!/^\d{4,6}$/.test(pin)) return "A PIN must have 4 to 6 digits.";
  return null;
}

function derive(pin: string, salt: Buffer) {
  return new Promise<Buffer>((resolve, reject) => scrypt(pin, salt, KEY_LENGTH, { N: COST }, (error, key) => (error ? reject(error) : resolve(key))));
}

export async function hashPin(pin: string) {
  const salt = randomBytes(16);
  return `scrypt$${salt.toString("base64")}$${(await derive(pin, salt)).toString("base64")}`;
}

export async function verifyPin(pin: string, stored: string) {
  const [scheme, salt, hash] = stored.split("$");
  if (scheme !== "scrypt" || !salt || !hash) return false;
  const expected = Buffer.from(hash, "base64");
  const actual = await derive(pin, Buffer.from(salt, "base64"));
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

/** Keeps the last 10 digits, so "+91 98765 43210" and "9876543210" are the same phone. */
export function normalizePhone(value: string): string | null {
  const digits = value.replace(/\D/g, "");
  const phone = digits.length === 12 && digits.startsWith("91") ? digits.slice(2) : digits;
  return /^\d{10}$/.test(phone) ? phone : null;
}
