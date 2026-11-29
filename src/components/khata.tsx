"use client";

import Link from "next/link";
import { useActionState, useRef, useState } from "react";
import { addCustomerAction, addKhataAction, reverseKhataAction, type FormState } from "@/app/actions";
import type { Dict } from "@/lib/i18n";
import { formatMoney } from "@/lib/money";
import { matchScore } from "@/lib/search";

type Texts = Dict["khata"];

/** Wraps a khata action: a lost network shows a clear message in place of an error screen. */
function useKhataAction(action: (state: FormState, form: FormData) => Promise<FormState>, offline: string, withRequestId: boolean) {
  const requestId = useRef<string | null>(null);
  return useActionState(async (previous: FormState, form: FormData) => {
    if (withRequestId) {
      requestId.current ??= crypto.randomUUID();
      form.set("requestId", requestId.current);
    }
    try {
      const result = await action(previous, form);
      if (result?.ok) requestId.current = null;
      return result;
    } catch {
      return { error: offline };
    }
  }, undefined);
}

export function CustomerList({ t, customers }: { t: Texts; customers: { id: string; name: string; phone: string; balancePaise: number; old: boolean }[] }) {
  const [search, setSearch] = useState("");
  const shown = search.trim() ? customers.filter((customer) => matchScore(search, [customer.name, customer.phone]) > 0) : [...customers].sort((a, b) => b.balancePaise - a.balancePaise);
  return (
    <div className="stack">
      <input type="search" className="search-input" placeholder={t.search} aria-label={t.search} value={search} onChange={(event) => setSearch(event.target.value)} />
      <section className="card list-card">
        {shown.length === 0 && <p className="muted">{t.empty}</p>}
        {shown.map((customer) => (
          <Link prefetch={false} key={customer.id} href={`/shop/khata/${customer.id}`} className="list-row">
            <div className="list-main">
              <strong>{customer.name}</strong>
              {customer.old && <span className="due-old">{t.old}</span>}
            </div>
            <div className="list-end">
              <strong>{formatMoney(customer.balancePaise)}</strong>
            </div>
          </Link>
        ))}
      </section>
    </div>
  );
}

export function NewCustomerForm({ t }: { t: Texts }) {
  const [state, action, pending] = useActionState(addCustomerAction, undefined);
  return (
    <form action={action} className="form-grid" style={{ marginTop: 10 }}>
      {state?.error && <p className="notice error" role="alert">{state.error}</p>}
      <label className="field">
        <span>{t.name}</span>
        <input name="name" required maxLength={60} />
      </label>
      <label className="field">
        <span>{t.phone}</span>
        <input name="phone" type="tel" inputMode="numeric" maxLength={20} />
      </label>
      <button className="btn" disabled={pending}>{pending ? "…" : t.addCustomer}</button>
    </form>
  );
}

/** Two large buttons: credit given, or payment received (cash or UPI). Then the amount. */
export function KhataEntryForm({ t, customerId }: { t: Texts; customerId: string }) {
  const [kind, setKind] = useState<"CREDIT" | "REPAYMENT" | "OPENING">("CREDIT");
  const [mode, setMode] = useState<"CASH" | "UPI">("CASH");
  const [state, action, pending] = useKhataAction(addKhataAction, t.offline, true);
  return (
    <form action={action} className="card stack" key={state?.ok ? "saved" : "form"}>
      <div className="seg-control" role="tablist">
        <button type="button" role="tab" aria-selected={kind === "CREDIT"} onClick={() => setKind("CREDIT")}>{t.credit}</button>
        <button type="button" role="tab" aria-selected={kind === "REPAYMENT"} onClick={() => setKind("REPAYMENT")}>{t.payment}</button>
      </div>
      <input type="hidden" name="customerId" value={customerId} />
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="mode" value={kind === "REPAYMENT" ? mode : ""} />
      {kind === "REPAYMENT" && (
        <div className="chips wrap" role="radiogroup">
          <button type="button" className="chip" role="radio" aria-checked={mode === "CASH"} onClick={() => setMode("CASH")}>{t.cash}</button>
          <button type="button" className="chip" role="radio" aria-checked={mode === "UPI"} onClick={() => setMode("UPI")}>{t.upi}</button>
        </div>
      )}
      <label className="field cash">
        <span>{t.amount}</span>
        <div className="cash-input">
          <span aria-hidden="true">₹</span>
          <input name="amount" inputMode="decimal" required autoComplete="off" />
        </div>
      </label>
      <label className="field">
        <span>{t.note}</span>
        <input name="note" maxLength={200} />
      </label>
      {state?.error && <p className="notice error" role="alert">{state.error}</p>}
      {state?.ok && <p className="notice">{t.saved}</p>}
      <button className="btn block big" disabled={pending}>{pending ? "…" : t.save}</button>
      <button type="button" className="link-button small-link" onClick={() => setKind("OPENING")} aria-pressed={kind === "OPENING"}>
        {kind === "OPENING" ? `✓ ${t.opening}` : t.opening}
      </button>
    </form>
  );
}

export function UndoKhataButton({ t, entryId }: { t: Texts; entryId: string }) {
  const [asking, setAsking] = useState(false);
  const [state, action, pending] = useKhataAction(reverseKhataAction, t.offline, false);
  return (
    <form action={action} className="two-tap">
      <input type="hidden" name="entryId" value={entryId} />
      {asking ? (
        <button className="btn danger small" disabled={pending}>{pending ? "…" : t.undoAgain}</button>
      ) : (
        <button type="button" className="link-button small-link" onClick={() => setAsking(true)}>{t.undo}</button>
      )}
      {state?.error && <span className="form-error-inline">{state.error}</span>}
    </form>
  );
}
