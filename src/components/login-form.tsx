"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { login } from "@/app/actions";
import type { Dict } from "@/lib/i18n";
import type { Remembered } from "@/server/remember";

/**
 * The phone remembers the last person who logged in, so a worker types only the PIN.
 * The form sends by itself when the PIN has the known length.
 */
export function LoginForm({ t, remembered: rememberedOnServer }: { t: Dict["login"]; remembered: Remembered | null }) {
  const formRef = useRef<HTMLFormElement>(null);
  const [state, action, pending] = useActionState(login, undefined);
  const [remembered, setRemembered] = useState(rememberedOnServer);
  const [phone, setPhone] = useState(() => remembered?.phone ?? "");
  const [pin, setPin] = useState("");
  const [shownError, setShownError] = useState<number | undefined>();

  // A wrong PIN clears the dots, so the person can type again at once.
  if (state?.at && state.at !== shownError) {
    setShownError(state.at);
    setPin("");
  }

  const press = (digit: string) => {
    if (pending || pin.length >= 6) return;
    const next = pin + digit;
    setPin(next);
    if (remembered && next.length === remembered.pinLength) {
      // Let React render the last dot, then send.
      setTimeout(() => formRef.current?.requestSubmit(), 60);
    }
  };

  // On a computer, the number keys also work.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement) return;
      if (/^\d$/.test(event.key)) document.querySelector<HTMLButtonElement>(`.keypad [data-digit="${event.key}"]`)?.click();
      if (event.key === "Backspace") document.querySelector<HTMLButtonElement>(".keypad [data-digit=back]")?.click();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const forget = () => {
    setRemembered(null);
    setPhone("");
    setPin("");
  };

  const length = remembered?.pinLength ?? 6;

  return (
    <form
      ref={formRef}
      action={action}
      className="login-form"
    >
      {state?.error && <p className="notice error" role="alert">{state.error === "locked" ? t.locked : t.wrong}</p>}
      {remembered ? (
        <div className="who-card">
          <span className="avatar" aria-hidden="true">{remembered.name.slice(0, 1).toUpperCase()}</span>
          <strong>
            {remembered.name}
            {remembered.shopName ? ` · ${remembered.shopName}` : ""}
          </strong>
          <button type="button" className="link-button" onClick={forget}>{t.notYou}</button>
          <input type="hidden" name="phone" value={phone} />
        </div>
      ) : (
        <label className="field">
          <span>{t.phone}</span>
          <input name="phone" type="tel" inputMode="numeric" autoComplete="tel" required value={phone} onChange={(event) => setPhone(event.target.value)} />
        </label>
      )}
      <input type="hidden" name="pin" value={pin} />
      <p className="pin-label">{t.enterPin}</p>
      <div className="pin-dots" aria-label={`${pin.length} / ${length}`}>
        {Array.from({ length }, (_, index) => (
          <span key={index} className={index < pin.length ? "filled" : ""} />
        ))}
      </div>
      <div className="keypad">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((digit) => (
          <button type="button" key={digit} data-digit={digit} className="key" onClick={() => press(digit)}>{digit}</button>
        ))}
        <span />
        <button type="button" data-digit="0" className="key" onClick={() => press("0")}>0</button>
        <button type="button" data-digit="back" className="key small" aria-label={t.deleteDigit} onClick={() => setPin(pin.slice(0, -1))}>⌫</button>
      </div>
      {!remembered && (
        <button className="btn block" disabled={pending || pin.length < 4}>{t.submit}</button>
      )}
    </form>
  );
}
