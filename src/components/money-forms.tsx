"use client";

import { useActionState, useState } from "react";
import { addAccountAction, addExpenseAction, addIncomeAction, addTransferAction, editAccountAction, editSupplierAction, openingBalanceAction, reverseEntryAction, saveCloseAction, type FormState } from "@/app/actions";
import type { Dict } from "@/lib/i18n";
import { formatMoney, priceToPaise } from "@/lib/money";
import { useStampedAction } from "./use-stamped-action";

type Option = { id: string; name: string };
type AccountOption = Option & { kind: "CASH" | "BANK"; shopId: string | null };

/**
 * The account a payment comes from. When the chosen shop has its own cash account (for example,
 * the kirana cash that one person keeps), that account is selected. The person can change it.
 */
export function AccountSelect({ accounts, shopId, name = "accountId" }: { accounts: AccountOption[]; shopId: string | null; name?: string }) {
  const own = shopId ? accounts.find((account) => account.kind === "CASH" && account.shopId === shopId) : undefined;
  return (
    // A new key makes a new select, so a change of shop selects that shop's account again.
    <select key={shopId ?? ""} name={name} defaultValue={own?.id ?? accounts[0]?.id}>
      {accounts.map((account) => (
        <option key={account.id} value={account.id}>{account.name}</option>
      ))}
    </select>
  );
}

export function Result({ state, saved }: { state: FormState; saved?: string }) {
  if (state?.error) return <p className="notice error" role="alert">{state.error}</p>;
  if (state?.ok && saved) return <p className="notice">{saved}</p>;
  return null;
}

/** Reverse needs two taps: the first tap asks, the second tap adds the correcting entry. */
export function ReverseButton({ entryId, label, confirmLabel }: { entryId: string; label: string; confirmLabel: string }) {
  const [asking, setAsking] = useState(false);
  const [state, action, pending] = useActionState(reverseEntryAction, undefined);
  return (
    <form action={action}>
      <input type="hidden" name="entryId" value={entryId} />
      {asking ? (
        <button className="btn danger small" disabled={pending}>{pending ? "…" : confirmLabel}</button>
      ) : (
        <button type="button" className="link-button small-link" onClick={() => setAsking(true)}>{label}</button>
      )}
      {state?.error && <span className="muted" style={{ color: "var(--red)" }}>{state.error}</span>}
    </form>
  );
}

/** One shop's line on "Close the day": the worker's cash, the owner's count, the difference, and UPI. */
export function CloseShopForm({ t, savedLabel, saveLabel, shop, salesDate, workerCashPaise, ownerCashPaise, upiPaise, hasBank, cashAccountName }: {
  t: Dict["money"];
  savedLabel: string;
  saveLabel: string;
  shop: Option;
  salesDate: string;
  workerCashPaise: number | null;
  ownerCashPaise: number | null;
  upiPaise: number | null;
  hasBank: boolean;
  /** Set when the shop's cash goes to its own cash account, not to "Cash in hand". */
  cashAccountName: string | null;
}) {
  const [state, action, pending] = useActionState(saveCloseAction, undefined);
  const [cash, setCash] = useState(ownerCashPaise == null ? "" : String(ownerCashPaise / 100));
  const typed = priceToPaise(cash);
  const difference = typeof typed === "number" && workerCashPaise != null ? typed - workerCashPaise : null;
  return (
    <form action={action} className="card close-card">
      <input type="hidden" name="shopId" value={shop.id} />
      <input type="hidden" name="salesDate" value={salesDate} />
      <div className="row">
        <strong className="shop-name">{shop.name}</strong>
        <span className="muted">
          {t.workerCash}: {workerCashPaise == null ? "—" : formatMoney(workerCashPaise)}
        </span>
      </div>
      <div className="form-grid two">
        <label className="field">
          <span>{t.ownerCash}</span>
          <input name="ownerCash" inputMode="decimal" value={cash} onChange={(event) => setCash(event.target.value)} />
          {cashAccountName && <small>{t.cashGoesTo} {cashAccountName}</small>}
          {difference !== null && difference !== 0 && (
            <small className="difference">
              {t.difference}: {difference > 0 ? "+" : ""}
              {formatMoney(difference)}
            </small>
          )}
        </label>
        <label className="field">
          <span>{t.upi}</span>
          <input name="upi" inputMode="decimal" defaultValue={upiPaise == null ? "" : String(upiPaise / 100)} disabled={!hasBank} />
          {!hasBank && <small>{t.noBank}</small>}
        </label>
      </div>
      <Result state={state} saved={savedLabel} />
      <button className="btn" disabled={pending}>{pending ? "…" : saveLabel}</button>
    </form>
  );
}

export function ExpenseForm({ t, today, accounts, shops, categories }: { t: Dict["money"]; today: string; accounts: AccountOption[]; shops: Option[]; categories: string[] }) {
  const [state, action, pending] = useStampedAction(addExpenseAction);
  const [category, setCategory] = useState(categories[0]);
  const [shopId, setShopId] = useState("");
  return (
    <form action={action} className="stack">
      <Result state={state} />
      <label className="field cash">
        <span>{t.amount}</span>
        <div className="cash-input">
          <span aria-hidden="true">₹</span>
          <input name="amount" inputMode="decimal" required autoComplete="off" />
        </div>
      </label>
      <div className="field">
        <span>{t.category}</span>
        <div className="chips wrap" role="radiogroup">
          {categories.map((name) => (
            <button type="button" key={name} className="chip" role="radio" aria-checked={category === name} onClick={() => setCategory(name)}>
              {t.categories[name as keyof typeof t.categories]}
            </button>
          ))}
        </div>
        <input type="hidden" name="category" value={category} />
      </div>
      <div className="card form-grid two">
        <label className="field">
          <span>{t.shop}</span>
          <select name="shopId" value={shopId} onChange={(event) => setShopId(event.target.value)}>
            <option value="">{t.common}</option>
            {shops.map((shop) => (
              <option key={shop.id} value={shop.id}>{shop.name}</option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>{t.account}</span>
          <AccountSelect accounts={accounts} shopId={shopId || null} />
        </label>
        <label className="field">
          <span>{t.date}</span>
          <input name="date" type="date" defaultValue={today} required />
        </label>
        <label className="field">
          <span>{t.note}</span>
          <input name="note" maxLength={300} />
        </label>
      </div>
      <div className="bottom-action owner">
        <button className="btn block big" disabled={pending}>{pending ? "…" : t.saveExpense}</button>
      </div>
    </form>
  );
}

export function TransferForm({ t, today, accounts }: { t: Dict["money"]; today: string; accounts: (Option & { balancePaise: number })[] }) {
  const [state, action, pending] = useStampedAction(addTransferAction);
  return (
    <form action={action} className="stack">
      <Result state={state} />
      <label className="field cash">
        <span>{t.amount}</span>
        <div className="cash-input">
          <span aria-hidden="true">₹</span>
          <input name="amount" inputMode="decimal" required autoComplete="off" />
        </div>
      </label>
      <div className="card form-grid two">
        <label className="field">
          <span>{t.from}</span>
          <select name="fromId" defaultValue={accounts[1]?.id ?? accounts[0]?.id}>
            {accounts.map((account) => (
              <option key={account.id} value={account.id}>{account.name} ({formatMoney(account.balancePaise)})</option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>{t.to}</span>
          <select name="toId" defaultValue={accounts[0]?.id}>
            {accounts.map((account) => (
              <option key={account.id} value={account.id}>{account.name}</option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>{t.date}</span>
          <input name="date" type="date" defaultValue={today} required />
        </label>
        <label className="field">
          <span>{t.note}</span>
          <input name="note" maxLength={300} />
        </label>
      </div>
      <div className="bottom-action owner">
        <button className="btn block big" disabled={pending}>{pending ? "…" : t.saveTransfer}</button>
      </div>
    </form>
  );
}

export function AccountForm({ t, shops, savedLabel }: { t: Dict["money"]; shops: Option[]; savedLabel: string }) {
  const [state, action, pending] = useActionState(addAccountAction, undefined);
  const [kind, setKind] = useState<"BANK" | "CASH">("BANK");
  return (
    <form action={action} className="card form-grid">
      <Result state={state} saved={savedLabel} />
      <div className="form-grid two">
        <label className="field">
          <span>{t.accountName}</span>
          <input name="name" required maxLength={60} placeholder="SBI Shop 1" />
        </label>
        <label className="field">
          <span>{t.kind}</span>
          <select name="kind" value={kind} onChange={(event) => setKind(event.target.value as "BANK" | "CASH")}>
            <option value="BANK">{t.BANK}</option>
            <option value="CASH">{t.CASH}</option>
          </select>
        </label>
        <label className="field">
          <span>{kind === "BANK" ? t.linkedShop : t.linkedCashShop}</span>
          <select name="shopId" defaultValue="">
            <option value="">{t.none}</option>
            {shops.map((shop) => (
              <option key={shop.id} value={shop.id}>{shop.name}</option>
            ))}
          </select>
        </label>
      </div>
      <button className="btn" disabled={pending}>{pending ? "…" : t.addAccount}</button>
    </form>
  );
}

export function IncomeForm({ t, today, accounts, shops }: { t: Dict["money"]; today: string; accounts: AccountOption[]; shops: Option[] }) {
  const [state, action, pending] = useStampedAction(addIncomeAction);
  const [shopId, setShopId] = useState("");
  return (
    <form action={action} className="stack">
      <Result state={state} />
      <label className="field cash">
        <span>{t.amount}</span>
        <div className="cash-input">
          <span aria-hidden="true">₹</span>
          <input name="amount" inputMode="decimal" required autoComplete="off" />
        </div>
      </label>
      <div className="card form-grid two">
        <label className="field">
          <span>{t.shop}</span>
          <select name="shopId" value={shopId} onChange={(event) => setShopId(event.target.value)}>
            <option value="">{t.common}</option>
            {shops.map((shop) => (
              <option key={shop.id} value={shop.id}>{shop.name}</option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>{t.account}</span>
          <AccountSelect accounts={accounts} shopId={shopId || null} />
        </label>
        <label className="field">
          <span>{t.date}</span>
          <input name="date" type="date" defaultValue={today} required />
        </label>
        <label className="field">
          <span>{t.note}</span>
          <input name="note" maxLength={300} />
        </label>
      </div>
      <div className="bottom-action owner">
        <button className="btn block big" disabled={pending}>{pending ? "…" : t.saveIncome}</button>
      </div>
    </form>
  );
}

/** Change the name, the linked shop or "in use" of an account, and add its opening balance. */
export function AccountEditForm({ t, savedLabel, saveLabel, today, account, shops }: { t: Dict["money"]; savedLabel: string; saveLabel: string; today: string; account: { id: string; name: string; kind: "CASH" | "BANK"; shopId: string | null; active: boolean; isCash: boolean }; shops: Option[] }) {
  const [state, action, pending] = useActionState(editAccountAction, undefined);
  const [openState, openAction, opening] = useStampedAction(openingBalanceAction);
  return (
    <div className="stack" style={{ gap: 10, paddingTop: 10 }}>
      <form action={action} className="form-grid">
        <Result state={state} saved={savedLabel} />
        <input type="hidden" name="id" value={account.id} />
        <div className="form-grid two">
          <label className="field">
            <span>{t.accountName}</span>
            <input name="name" defaultValue={account.name} required maxLength={60} readOnly={account.isCash} />
          </label>
          {!account.isCash && (
            <label className="field">
              <span>{account.kind === "BANK" ? t.linkedShop : t.linkedCashShop}</span>
              <select name="shopId" defaultValue={account.shopId ?? ""}>
                <option value="">{t.none}</option>
                {shops.map((shop) => (
                  <option key={shop.id} value={shop.id}>{shop.name}</option>
                ))}
              </select>
            </label>
          )}
        </div>
        {!account.isCash && (
          <label className="check">
            <input type="checkbox" name="active" defaultChecked={account.active} /> {t.active}
          </label>
        )}
        {account.isCash && <input type="hidden" name="active" value="on" />}
        <button className="btn secondary small" disabled={pending}>{pending ? "…" : saveLabel}</button>
      </form>
      <form action={openAction} className="form-grid">
        <Result state={openState} saved={savedLabel} />
        <input type="hidden" name="accountId" value={account.id} />
        <input type="hidden" name="date" value={today} />
        <label className="field">
          <span>{t.openingBalance} (₹)</span>
          <input name="amount" inputMode="decimal" required />
        </label>
        <label className="check">
          <input type="checkbox" name="negative" /> {t.negative}
        </label>
        <button className="btn secondary small" disabled={opening}>{opening ? "…" : t.openingBalance}</button>
      </form>
    </div>
  );
}

export function SupplierEditForm({ t, savedLabel, saveLabel, supplier, activeLabel }: { t: Dict["dues"]; savedLabel: string; saveLabel: string; supplier: { id: string; name: string; phone: string; active: boolean }; activeLabel: string }) {
  const [state, action, pending] = useActionState(editSupplierAction, undefined);
  return (
    <form action={action} className="form-grid">
      <Result state={state} saved={savedLabel} />
      <input type="hidden" name="id" value={supplier.id} />
      <div className="form-grid two">
        <label className="field">
          <span>{t.name}</span>
          <input name="name" defaultValue={supplier.name} required maxLength={80} />
        </label>
        <label className="field">
          <span>{t.phone}</span>
          <input name="phone" type="tel" defaultValue={supplier.phone} maxLength={20} />
        </label>
      </div>
      <label className="check">
        <input type="checkbox" name="active" defaultChecked={supplier.active} /> {activeLabel}
      </label>
      <button className="btn secondary small" disabled={pending}>{pending ? "…" : saveLabel}</button>
    </form>
  );
}
