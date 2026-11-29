"use client";

import { useActionState, useState } from "react";
import { savePerson, saveShop, setPersonPin } from "@/app/actions";
import type { Dict } from "@/lib/i18n";

function Result({ state, ok }: { state: { error?: string; ok?: boolean } | undefined; ok: string }) {
  if (state?.error) return <p className="notice error" role="alert">{state.error}</p>;
  if (state?.ok) return <p className="notice">{ok}</p>;
  return null;
}

export function ShopForm({ t, shop }: { t: Dict; shop: { id: string; name: string; code: string; kind: "PAAN" | "KIRANA"; sortOrder: number; active: boolean } | null }) {
  const [state, action, pending] = useActionState(saveShop, undefined);
  return (
    <form action={action} className="form-grid" style={{ marginTop: 10 }}>
      <Result state={state} ok={t.saved} />
      {shop && <input type="hidden" name="id" value={shop.id} />}
      <div className="form-grid two">
        <label className="field">
          <span>{t.shops.shopName}</span>
          <input name="name" defaultValue={shop?.name} required maxLength={60} />
        </label>
        <label className="field">
          <span>{t.shops.code}</span>
          <input name="code" defaultValue={shop?.code} maxLength={4} placeholder="S1" style={{ textTransform: "uppercase" }} />
          <small>{t.shops.codeHint}</small>
        </label>
        <label className="field">
          <span>{t.shops.kind}</span>
          <select name="kind" defaultValue={shop?.kind ?? "PAAN"}>
            <option value="PAAN">{t.shops.PAAN}</option>
            <option value="KIRANA">{t.shops.KIRANA}</option>
          </select>
        </label>
      </div>
      <input type="hidden" name="sortOrder" value={shop?.sortOrder ?? 0} />
      {shop && (
        <label className="check">
          <input type="checkbox" name="active" defaultChecked={shop.active} /> {t.items.active}
        </label>
      )}
      <button className="btn small" disabled={pending}>{t.save}</button>
    </form>
  );
}

export function PersonForm({ t, shops }: { t: Dict; shops: { id: string; name: string }[] }) {
  const [state, action, pending] = useActionState(savePerson, undefined);
  const [role, setRole] = useState<"WORKER" | "OWNER">("WORKER");
  return (
    <form action={action} className="form-grid" style={{ marginTop: 10 }}>
      <Result state={state} ok={t.saved} />
      <div className="form-grid two">
        <label className="field">
          <span>{t.shops.personName}</span>
          <input name="name" required maxLength={60} />
        </label>
        <label className="field">
          <span>{t.login.phone}</span>
          <input name="phone" type="tel" inputMode="numeric" required />
        </label>
        <label className="field">
          <span>{t.shops.role}</span>
          <select name="role" value={role} onChange={(event) => setRole(event.target.value as "WORKER" | "OWNER")}>
            <option value="WORKER">{t.shops.WORKER}</option>
            <option value="OWNER">{t.shops.OWNER}</option>
          </select>
        </label>
        {role === "WORKER" && (
          <label className="field">
            <span>{t.shops.shop}</span>
            <select name="shopId" required defaultValue="">
              <option value="" disabled>—</option>
              {shops.map((shop) => (
                <option key={shop.id} value={shop.id}>{shop.name}</option>
              ))}
            </select>
          </label>
        )}
        <label className="field">
          <span>{t.login.pin}</span>
          <input name="pin" inputMode="numeric" pattern="[0-9]*" minLength={role === "OWNER" ? 6 : 4} maxLength={6} required />
        </label>
      </div>
      <button className="btn small" disabled={pending}>{t.shops.addPerson}</button>
    </form>
  );
}

export function PinForm({ t, id }: { t: Dict; id: string }) {
  const [state, action, pending] = useActionState(setPersonPin, undefined);
  return (
    <form action={action} className="row" style={{ gap: 6, justifyContent: "end" }}>
      <input type="hidden" name="id" value={id} />
      <input name="pin" inputMode="numeric" pattern="[0-9]*" maxLength={6} placeholder={t.shops.newPin} aria-label={t.shops.newPin} required style={{ border: "1px solid var(--line)", borderRadius: 8, minHeight: 36, padding: "4px 8px", width: 110 }} />
      <button className="btn secondary small" disabled={pending}>{t.shops.setPin}</button>
      {state?.error && <span className="muted" style={{ color: "var(--red)", width: "100%" }}>{state.error}</span>}
      {state?.ok && <span className="muted" style={{ width: "100%" }}>{t.saved}</span>}
    </form>
  );
}
