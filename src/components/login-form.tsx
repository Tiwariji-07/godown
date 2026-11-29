"use client";

import { useActionState } from "react";
import { login } from "@/app/actions";
import type { Dict } from "@/lib/i18n";

export function LoginForm({ t }: { t: Dict["login"] }) {
  const [state, action, pending] = useActionState(login, undefined);
  return (
    <form action={action} className="form-grid">
      {state?.error && <p className="notice error" role="alert">{state.error === "locked" ? t.locked : t.wrong}</p>}
      <label className="field">
        <span>{t.phone}</span>
        <input name="phone" type="tel" inputMode="numeric" autoComplete="tel" required />
      </label>
      <label className="field">
        <span>{t.pin}</span>
        <input name="pin" type="password" inputMode="numeric" pattern="[0-9]*" autoComplete="current-password" maxLength={6} required />
      </label>
      <button className="btn block" disabled={pending}>{t.submit}</button>
    </form>
  );
}
