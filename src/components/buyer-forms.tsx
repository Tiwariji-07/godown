"use client";

import { useActionState, useState } from "react";
import { addBuyerAction, editBuyerAction, saveSaleAction, setBuyerPriceAction, type FormState } from "@/app/actions";
import type { Dict } from "@/lib/i18n";
import { formatMoney, priceToPaise } from "@/lib/money";
import { matchScore } from "@/lib/search";
import { Result } from "./money-forms";

type Buyer = { id: string; name: string; phone: string; marginBps: number; active: boolean };

/** Add a buyer (no `buyer`) or change one. */
export function BuyerForm({ t, saveLabel, buyer, activeLabel, savedLabel }: { t: Dict["buyers"]; saveLabel: string; buyer?: Buyer; activeLabel?: string; savedLabel?: string }) {
  const [state, action, pending] = useActionState(buyer ? editBuyerAction : addBuyerAction, undefined);
  return (
    <form action={action} className="card form-grid">
      <Result state={state} saved={savedLabel} />
      {buyer && <input type="hidden" name="id" value={buyer.id} />}
      <div className="form-grid two">
        <label className="field">
          <span>{t.name}</span>
          <input name="name" required maxLength={80} defaultValue={buyer?.name} />
        </label>
        <label className="field">
          <span>{t.phone}</span>
          <input name="phone" type="tel" maxLength={20} defaultValue={buyer?.phone} />
        </label>
        <label className="field">
          <span>{t.margin}</span>
          <input name="margin" inputMode="decimal" defaultValue={buyer ? String(buyer.marginBps / 100) : "8"} />
        </label>
      </div>
      {buyer && (
        <label className="check">
          <input type="checkbox" name="active" defaultChecked={buyer.active} /> {activeLabel}
        </label>
      )}
      <button className="btn" disabled={pending}>{pending ? "…" : saveLabel}</button>
    </form>
  );
}

type ItemOption = { id: string; name: string; localNames: string[]; units: { id: string; name: string; factor: number; suggestedPaise: number | null }[] };

/** Set or remove a fixed price for one item and unit. */
export function BuyerPriceForm({ t, buyerId, items, savedLabel }: { t: Dict["buyers"]; buyerId: string; items: ItemOption[]; savedLabel: string }) {
  const [state, action, pending] = useActionState(setBuyerPriceAction, undefined);
  return (
    <form action={action} className="form-grid">
      <Result state={state} saved={savedLabel} />
      <input type="hidden" name="buyerId" value={buyerId} />
      <div className="form-grid two">
        <label className="field">
          <span>{t.item}</span>
          <select name="itemUnit" required defaultValue="">
            <option value="" disabled>—</option>
            {items.flatMap((item) =>
              item.units.map((unit) => (
                <option key={`${item.id}:${unit.id}`} value={`${item.id}:${unit.id}`}>
                  {item.name} · {unit.name}
                </option>
              )),
            )}
          </select>
        </label>
        <label className="field">
          <span>{t.price}</span>
          <input name="price" inputMode="decimal" />
        </label>
      </div>
      <small className="muted">{t.priceHint}</small>
      <button className="btn secondary small" disabled={pending}>{pending ? "…" : t.setPrice}</button>
    </form>
  );
}

type Line = { key: number; itemId: string; unitId: string; quantity: string; price: string };

/** A sale to an outside buyer: prices start at the buyer's price (fixed or cost + margin) and can be changed. */
export function SaleForm({ t, buyerId, today, items, accounts }: { t: Dict["buyers"]; buyerId: string; today: string; items: ItemOption[]; accounts: { id: string; name: string }[] }) {
  const [lines, setLines] = useState<Line[]>([]);
  const [search, setSearch] = useState("");
  const [received, setReceived] = useState("");
  const [problem, setProblem] = useState("");
  const [requestId] = useState(() => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : ""));
  const itemById = new Map(items.map((item) => [item.id, item]));
  const priceText = (paise: number | null) => (paise === null ? "" : String(paise / 100));

  const [state, action, pending] = useActionState(async (previous: FormState, form: FormData) => {
    const payloadLines = [];
    for (const line of lines) {
      const unitPricePaise = priceToPaise(line.price);
      const quantity = Number(line.quantity);
      if (unitPricePaise === null || unitPricePaise === "invalid" || !Number.isInteger(quantity) || quantity < 1) {
        setProblem(t.noCost);
        return previous;
      }
      payloadLines.push({ itemId: line.itemId, unitId: line.unitId, quantity, unitPricePaise });
    }
    const paidPaise = priceToPaise(received);
    if (paidPaise === "invalid") {
      setProblem(t.noCost);
      return previous;
    }
    setProblem("");
    form.set("payload", JSON.stringify({ requestId: requestId || crypto.randomUUID(), buyerId, saleDate: String(form.get("saleDate")), note: String(form.get("note") ?? ""), paidPaise: paidPaise ?? 0, accountId: String(form.get("accountId") ?? "") || null, lines: payloadLines }));
    return saveSaleAction(previous, form);
  }, undefined);

  const lineTotal = (line: Line) => {
    const price = priceToPaise(line.price);
    return typeof price === "number" ? price * (Number(line.quantity) || 0) : 0;
  };
  const total = lines.reduce((sum, line) => sum + lineTotal(line), 0);
  const query = search.trim();
  const results = query
    ? items
        .map((item) => ({ item, score: matchScore(query, [item.name, ...item.localNames]) }))
        .filter((entry) => entry.score > 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, 6)
        .map((entry) => entry.item)
    : [];
  const change = (key: number, patch: Partial<Line>) => setLines((current) => current.map((line) => (line.key === key ? { ...line, ...patch } : line)));
  const paid = priceToPaise(received);

  return (
    <form action={action} className="stack">
      {(problem || state?.error) && <p className="notice error" role="alert">{problem || state?.error}</p>}
      <div className="card stack">
        <input type="search" className="search-input" placeholder={t.search} aria-label={t.search} value={search} onChange={(event) => setSearch(event.target.value)} />
        {results.length > 0 && (
          <div className="search-results">
            {results.map((item) => (
              <button
                type="button"
                key={item.id}
                className="result-row"
                onClick={() => {
                  const unit = item.units[item.units.length - 1];
                  setLines((current) => [...current, { key: Date.now(), itemId: item.id, unitId: unit.id, quantity: "1", price: priceText(unit.suggestedPaise) }]);
                  setSearch("");
                }}
              >
                <span>{item.name}</span>
                <span className="muted">+</span>
              </button>
            ))}
          </div>
        )}
        {lines.map((line) => {
          const item = itemById.get(line.itemId)!;
          const unit = item.units.find((each) => each.id === line.unitId)!;
          return (
            <div key={line.key} className="purchase-line">
              <div className="row">
                <strong>{item.name}</strong>
                <button type="button" className="link-button" onClick={() => setLines((current) => current.filter((each) => each.key !== line.key))}>✕</button>
              </div>
              <div className="purchase-fields">
                <label className="field">
                  <span>{t.quantity}</span>
                  <input inputMode="numeric" value={line.quantity} onChange={(event) => change(line.key, { quantity: event.target.value.replace(/\D/g, "") })} />
                </label>
                <label className="field">
                  <span>{t.unit}</span>
                  <select
                    value={line.unitId}
                    onChange={(event) => {
                      const next = item.units.find((each) => each.id === event.target.value)!;
                      change(line.key, { unitId: next.id, price: priceText(next.suggestedPaise) });
                    }}
                  >
                    {item.units.map((each) => (
                      <option key={each.id} value={each.id}>{each.name}</option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span>{t.price}</span>
                  <input inputMode="decimal" value={line.price} placeholder={unit.suggestedPaise === null ? t.noCost : ""} onChange={(event) => change(line.key, { price: event.target.value })} />
                </label>
              </div>
              <div className="line-total">{formatMoney(lineTotal(line))}</div>
            </div>
          );
        })}
      </div>
      <div className="card stack">
        <div className="row bill-total">
          <span>{t.total}</span>
          <strong>{formatMoney(total)}</strong>
        </div>
        <div className="form-grid two">
          <label className="field">
            <span>{t.received}</span>
            <div className="row" style={{ flexWrap: "nowrap" }}>
              <input inputMode="decimal" value={received} onChange={(event) => setReceived(event.target.value)} />
              <button type="button" className="btn secondary small" onClick={() => setReceived(String(total / 100))}>= {formatMoney(total)}</button>
            </div>
          </label>
          <label className="field">
            <span>{t.into}</span>
            <select name="accountId" defaultValue={accounts[0]?.id}>
              {accounts.map((account) => (
                <option key={account.id} value={account.id}>{account.name}</option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>{t.date}</span>
            <input type="date" name="saleDate" defaultValue={today} required />
          </label>
          <label className="field">
            <span>{t.note}</span>
            <input name="note" maxLength={500} />
          </label>
        </div>
        <div className="row">
          <span className="muted">{t.due}</span>
          <strong>{formatMoney(Math.max(0, total - (typeof paid === "number" ? paid : 0)))}</strong>
        </div>
      </div>
      <div className="bottom-action owner">
        <button className="btn block big" disabled={pending || lines.length === 0}>{pending ? "…" : `${t.saveSale} · ${formatMoney(total)}`}</button>
      </div>
    </form>
  );
}
