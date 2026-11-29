"use client";

import { useActionState, useState } from "react";
import type { FormState } from "@/app/actions";
import { Result } from "./money-forms";
import { useStampedAction } from "./use-stamped-action";

type Option = { id: string; name: string };

/** A payment to or from a supplier or buyer, or an old due: amount, account, date. */
export function PartyMoneyForm({ action, partyId, accounts, today, labels, savedLabel, showAccount = true }: {
  action: (state: FormState, form: FormData) => Promise<FormState>;
  partyId: string;
  accounts: Option[];
  today: string;
  labels: { amount: string; account: string; date: string; note: string; submit: string };
  savedLabel: string;
  showAccount?: boolean;
}) {
  const [state, run, pending] = useStampedAction(action);
  return (
    <form action={run} className="form-grid">
      <Result state={state} saved={savedLabel} />
      <input type="hidden" name="partyId" value={partyId} />
      <div className="form-grid two">
        <label className="field">
          <span>{labels.amount}</span>
          <input name="amount" inputMode="decimal" required autoComplete="off" />
        </label>
        {showAccount && (
          <label className="field">
            <span>{labels.account}</span>
            <select name="accountId" defaultValue={accounts[0]?.id}>
              {accounts.map((account) => (
                <option key={account.id} value={account.id}>{account.name}</option>
              ))}
            </select>
          </label>
        )}
        <label className="field">
          <span>{labels.date}</span>
          <input name="date" type="date" defaultValue={today} required />
        </label>
        <label className="field">
          <span>{labels.note}</span>
          <input name="note" maxLength={300} />
        </label>
      </div>
      <button className="btn" disabled={pending}>{pending ? "…" : labels.submit}</button>
    </form>
  );
}

/** A two-tap button for a cancel or undo: the first tap asks, the second tap does it. */
export function TwoTapButton({ action, id, label, confirmLabel, name = "id" }: { action: (state: FormState, form: FormData) => Promise<FormState>; id: string; label: string; confirmLabel: string; name?: string }) {
  const [asking, setAsking] = useState(false);
  const [state, run, pending] = useActionState(action, undefined);
  return (
    <form action={run} className="two-tap">
      <input type="hidden" name={name} value={id} />
      {asking ? (
        <button className="btn danger small" disabled={pending}>{pending ? "…" : confirmLabel}</button>
      ) : (
        <button type="button" className="link-button small-link" onClick={() => setAsking(true)}>{label}</button>
      )}
      {state?.error && <span className="form-error-inline">{state.error}</span>}
    </form>
  );
}
