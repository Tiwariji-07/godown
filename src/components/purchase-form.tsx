"use client";

import { useActionState, useState } from "react";
import { savePurchaseAction, type FormState } from "@/app/actions";
import type { Dict } from "@/lib/i18n";
import { formatMoney, priceToPaise } from "@/lib/money";
import { shrinkPhoto } from "@/lib/photo";
import { matchScore } from "@/lib/search";

type Unit = { id: string; name: string; factor: number };
type Item = { id: string; name: string; localNames: string[]; costPaise: number | null; units: Unit[] };
type Line = { key: number; itemId: string; unitId: string; quantity: string; price: string };

const BILL_PHOTO_SIZE = 1600;

/** A wholesale bill: find items, set quantity and price, see the total, and say how much was paid. */
export function PurchaseForm({ t, today, items, suppliers, accounts }: { t: Dict["purchase"]; today: string; items: Item[]; suppliers: string[]; accounts: { id: string; name: string }[] }) {
  const [lines, setLines] = useState<Line[]>([]);
  const [search, setSearch] = useState("");
  const [paid, setPaid] = useState("");
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [problem, setProblem] = useState("");
  const itemById = new Map(items.map((item) => [item.id, item]));

  const [state, action, pending] = useActionState(async (previous: FormState, form: FormData) => {
    const payloadLines = [];
    for (const line of lines) {
      const quantity = Number(line.quantity);
      const unitPricePaise = priceToPaise(line.price);
      if (!Number.isInteger(quantity) || quantity < 1 || unitPricePaise === null || unitPricePaise === "invalid") {
        setProblem(t.priceInvalid);
        return previous;
      }
      payloadLines.push({ itemId: line.itemId, unitId: line.unitId, quantity, unitPricePaise });
    }
    if (payloadLines.length === 0) {
      setProblem(t.noLines);
      return previous;
    }
    const paidPaise = priceToPaise(paid);
    if (paidPaise === "invalid") {
      setProblem(t.priceInvalid);
      return previous;
    }
    setProblem("");
    form.set(
      "payload",
      JSON.stringify({ supplierName: String(form.get("supplier") ?? ""), billDate: String(form.get("billDate") ?? ""), note: String(form.get("note") ?? ""), paidPaise: paidPaise ?? 0, accountId: String(form.get("accountId") ?? "") || null, lines: payloadLines }),
    );
    form.delete("photoFile");
    if (photo) form.set("photo", new File([photo], "bill", { type: photo.type }));
    return savePurchaseAction(previous, form);
  }, undefined);

  const lineTotal = (line: Line) => {
    const price = priceToPaise(line.price);
    const quantity = Number(line.quantity);
    return typeof price === "number" && Number.isInteger(quantity) ? price * quantity : 0;
  };
  const total = lines.reduce((sum, line) => sum + lineTotal(line), 0);
  const paidPaise = priceToPaise(paid);
  const due = total - (typeof paidPaise === "number" ? paidPaise : 0);

  const query = search.trim();
  const results = query
    ? items
        .map((item) => ({ item, score: matchScore(query, [item.name, ...item.localNames]) }))
        .filter((entry) => entry.score > 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, 6)
        .map((entry) => entry.item)
    : [];

  const addItem = (item: Item) => {
    const unit = item.units[item.units.length - 1];
    // Suggest the last cost for the selected unit, so a repeat bill needs only the quantity.
    const price = item.costPaise != null ? String((item.costPaise * unit.factor) / 100) : "";
    setLines((current) => [...current, { key: Date.now(), itemId: item.id, unitId: unit.id, quantity: "1", price }]);
    setSearch("");
  };
  const change = (key: number, patch: Partial<Line>) => setLines((current) => current.map((line) => (line.key === key ? { ...line, ...patch } : line)));

  return (
    <form action={action} className="stack">
      {(problem || state?.error) && <p className="notice error" role="alert">{problem || state?.error}</p>}
      <div className="card form-grid two">
        <label className="field">
          <span>{t.supplier}</span>
          <input name="supplier" list="suppliers" required maxLength={80} autoComplete="off" />
          <datalist id="suppliers">
            {suppliers.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
        </label>
        <label className="field">
          <span>{t.billDate}</span>
          <input name="billDate" type="date" defaultValue={today} required />
        </label>
      </div>

      <div className="card stack">
        <input type="search" className="search-input" placeholder={t.searchItem} aria-label={t.searchItem} value={search} onChange={(event) => setSearch(event.target.value)} />
        {results.length > 0 && (
          <div className="search-results">
            {results.map((item) => (
              <button type="button" key={item.id} className="result-row" onClick={() => addItem(item)}>
                <span>{item.name}</span>
                <span className="muted">+</span>
              </button>
            ))}
          </div>
        )}
        {lines.map((line) => {
          const item = itemById.get(line.itemId)!;
          return (
            <div key={line.key} className="purchase-line">
              <div className="row">
                <strong>{item.name}</strong>
                <button type="button" className="link-button" onClick={() => setLines((current) => current.filter((each) => each.key !== line.key))}>{t.remove}</button>
              </div>
              <div className="purchase-fields">
                <label className="field">
                  <span>{t.quantity}</span>
                  <input inputMode="numeric" pattern="[0-9]*" value={line.quantity} onChange={(event) => change(line.key, { quantity: event.target.value.replace(/\D/g, "") })} />
                </label>
                <label className="field">
                  <span>{t.unit}</span>
                  <select
                    value={line.unitId}
                    onChange={(event) => {
                      const unit = item.units.find((each) => each.id === event.target.value)!;
                      change(line.key, { unitId: unit.id, price: item.costPaise != null ? String((item.costPaise * unit.factor) / 100) : line.price });
                    }}
                  >
                    {item.units.map((unit) => (
                      <option key={unit.id} value={unit.id}>{unit.name}</option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span>{t.price}</span>
                  <input inputMode="decimal" value={line.price} onChange={(event) => change(line.key, { price: event.target.value })} />
                </label>
              </div>
              <div className="line-total">{formatMoney(lineTotal(line))}</div>
            </div>
          );
        })}
      </div>

      <div className="card stack">
        <div className="row bill-total">
          <span>{t.billTotal}</span>
          <strong>{formatMoney(total)}</strong>
        </div>
        <div className="form-grid two">
          <label className="field">
            <span>{t.paidNow}</span>
            <div className="row" style={{ flexWrap: "nowrap" }}>
              <input inputMode="decimal" value={paid} onChange={(event) => setPaid(event.target.value)} />
              <button type="button" className="btn secondary small" onClick={() => setPaid(String(total / 100))}>= {formatMoney(total)}</button>
            </div>
          </label>
          <label className="field">
            <span>{t.paidFrom}</span>
            <select name="accountId" defaultValue={accounts[0]?.id}>
              {accounts.map((account) => (
                <option key={account.id} value={account.id}>{account.name}</option>
              ))}
            </select>
          </label>
        </div>
        <div className="row">
          <span className="muted">{t.due}</span>
          <strong className={due > 0 ? "due" : ""}>{formatMoney(Math.max(0, due))}</strong>
        </div>
      </div>

      <div className="card form-grid">
        <label className="field">
          <span>{t.photo}</span>
          <input
            name="photoFile"
            type="file"
            accept="image/*"
            capture="environment"
            onChange={async (event) => {
              const file = event.target.files?.[0];
              setPhoto(file ? await shrinkPhoto(file, BILL_PHOTO_SIZE, false) : null);
            }}
          />
        </label>
        <label className="field">
          <span>{t.note}</span>
          <input name="note" maxLength={500} />
        </label>
      </div>

      <div className="bottom-action owner">
        <button className="btn block big" disabled={pending || lines.length === 0}>{pending ? "…" : `${t.save} · ${formatMoney(total)}`}</button>
      </div>
    </form>
  );
}
