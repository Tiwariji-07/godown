/** Cookie that keeps who last logged in on this phone (never the PIN). Logout keeps it. */
export const REMEMBER_COOKIE = "godown_last";
export type Remembered = { phone: string; name: string; shopName: string | null; pinLength: number };

export function readRemembered(value: string | undefined): Remembered | null {
  try {
    const parsed = JSON.parse(value ?? "null") as Remembered | null;
    return parsed && /^\d{10}$/.test(parsed.phone) && parsed.pinLength >= 4 && parsed.pinLength <= 6 ? parsed : null;
  } catch {
    return null;
  }
}
