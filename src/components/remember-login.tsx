"use client";

import { useEffect } from "react";

export type Remembered = { phone: string; name: string; shopName: string | null; pinLength: number };
export const REMEMBER_KEY = "godown:last-login";
export const PENDING_PIN_LENGTH_KEY = "godown:pending-pin-length";

/**
 * Runs on the first page after login. It keeps who logged in and the PIN length (never the PIN),
 * so next time the login screen shows the name and asks only for the PIN.
 */
export function RememberLogin({ phone, name, shopName }: { phone: string; name: string; shopName: string | null }) {
  useEffect(() => {
    try {
      const pending = Number(sessionStorage.getItem(PENDING_PIN_LENGTH_KEY));
      const previous = JSON.parse(localStorage.getItem(REMEMBER_KEY) ?? "null") as Remembered | null;
      const pinLength = pending >= 4 && pending <= 6 ? pending : previous?.phone === phone ? previous.pinLength : 0;
      if (pinLength) localStorage.setItem(REMEMBER_KEY, JSON.stringify({ phone, name, shopName, pinLength } satisfies Remembered));
      sessionStorage.removeItem(PENDING_PIN_LENGTH_KEY);
    } catch {
      // Without storage the person types the phone number next time. Nothing else breaks.
    }
  }, [phone, name, shopName]);
  return null;
}
