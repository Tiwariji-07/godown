"use client";

import { useActionState, useRef, useState } from "react";
import { AccountSelect } from "./money-forms";
import { readBillAction, savePurchaseAction, type FormState } from "@/app/actions";
import type { Dict } from "@/lib/i18n";
import { formatMoney, priceToPaise } from "@/lib/money";
import { shrinkPhoto } from "@/lib/photo";
import { matchScore } from "@/lib/search";

type Unit = { id: string; name: string; factor: number };
type Item = { id: string; name: string; localNames: string[]; avgCost: number | null; units: Unit[] };
type Line = { key: string; itemId: string; unitId: string; quantity: string; price: string };
type Kind = "GODOWN" | "SHOP_BILL" | "OPENING";

const BILL_PHOTO_SIZE = 1600;
const costText = (item: Item, unit: Unit) => (item.avgCost === null ? "" : String(Math.round(item.avgCost * unit.factor) / 100));

/**
 * A bill. Goods for the godown have lines (stock goes up). A bill for a shop (kirana) and an old
 * due have an amount only. A repeated send saves once; a bill number seen before asks first.
 */
export function PurchaseForm({ t, today, initialKind, initialSupplier, items, suppliers, accounts, shops, lowStockIds, readerOn }: {
  t: Dict["purchase"];
  today: string;
  initialKind: Kind;
  initialSupplier: string;
  items: Item[];
  suppliers: string[];
  accounts: { id: string; name: string; kind: "CASH" | "BANK"; shopId: string | null }[];
  shops: { id: string; name: string }[];
  lowStockIds: string[];
  readerOn: boolean;
}) {
  const [kind, setKind] = useState<Kind>(initialKind);
  const [billShopId, setBillShopId] = useState(shops[0]?.id ?? "");
  const [lines, setLines] = useState<Line[]>([]);
  const [search, setSearch] = useState("");
  const [paid, setPaid] = useState("");
  const [amount, setAmount] = useState("");
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [problem, setProblem] = useState("");
  const [duplicate, setDuplicate] = useState(false);
  const [reading, setReading] = useState(false);
  const [readNote, setReadNote] = useState("");
  const [billNumber, setBillNumber] = useState("");
  const [supplier, setSupplier] = useState(initialSupplier);
  const requestId = useRef<string | null>(null);
  const itemById = new Map(items.map((item) => [item.id, item]));
  const godown = kind === "GODOWN";

  const [state, action, pending] = useActionState(async (previous: FormState, form: FormData) => {
    const payloadLines = [];
    if (godown) {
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
    }
    const paidPaise = priceToPaise(paid);
    const amountPaise = godown ? 0 : priceToPaise(amount);
    if (paidPaise === "invalid" || amountPaise === "invalid" || (!godown && !amountPaise)) {
      setProblem(t.priceInvalid);
      return previous;
    }
    setProblem("");
    requestId.current ??= crypto.randomUUID();
    form.set(
      "payload",
      JSON.stringify({
        kind,
        supplierName: supplier,
        billDate: String(form.get("billDate") ?? ""),
        billNumber,
        note: String(form.get("note") ?? ""),
        requestId: requestId.current,
        allowDuplicate: duplicate,
        shopId: kind === "SHOP_BILL" ? String(form.get("shopId") ?? "") || null : null,
        amountPaise: amountPaise ?? 0,
        paidPaise: kind === "OPENING" ? 0 : (paidPaise ?? 0),
        accountId: String(form.get("accountId") ?? "") || null,
        lines: payloadLines,
      }),
    );
    form.delete("photoFile");
    if (photo) form.set("photo", new File([photo], "bill", { type: photo.type }));
    const result = await savePurchaseAction(previous, form);
    // A bill number seen before: show the warning and let the next tap save it anyway.
    if (result?.error && billNumber && result.error.endsWith(billNumber)) setDuplicate(true);
    return result;
  }, undefined);

  const lineTotal = (line: Line) => {
    const price = priceToPaise(line.price);
    const quantity = Number(line.quantity);
    return typeof price === "number" && Number.isInteger(quantity) ? price * quantity : 0;
  };
  const total = godown ? lines.reduce((sum, line) => sum + lineTotal(line), 0) : (() => {
    const value = priceToPaise(amount);
    return typeof value === "number" ? value : 0;
  })();
  const paidPaise = priceToPaise(paid);
  const due = total - (typeof paidPaise === "number" && kind !== "OPENING" ? paidPaise : 0);

  const query = search.trim();
  const results = query
    ? items
        .map((item) => ({ item, score: matchScore(query, [item.name, ...item.localNames]) }))
        .filter((entry) => entry.score > 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, 6)
        .map((entry) => entry.item)
    : [];

  const newLine = (item: Item, unit = item.units[item.units.length - 1], quantity = "1", price = costText(item, unit)): Line => ({ key: crypto.randomUUID(), itemId: item.id, unitId: unit.id, quantity, price });
  const addItem = (item: Item) => {
    setLines((current) => [...current, newLine(item)]);
    setSearch("");
  };
  const addLowStock = () => {
    const have = new Set(lines.map((line) => line.itemId));
    setLines((current) => [...current, ...lowStockIds.filter((id) => !have.has(id)).map((id) => itemById.get(id)).filter((item): item is Item => Boolean(item)).map((item) => newLine(item))]);
  };
  const change = (key: string, patch: Partial<Line>) => setLines((current) => current.map((line) => (line.key === key ? { ...line, ...patch } : line)));

  /** Fills draft lines from the bill photo. Names are matched to items; the owner checks each line. */
  const readPhoto = async () => {
    if (!photo) return;
    setReading(true);
    setReadNote("");
    const form = new FormData();
    form.set("photo", new File([photo], "bill", { type: photo.type }));
    try {
      const answer = await readBillAction(form);
      if (answer?.error || !answer?.bill) {
        setReadNote(answer?.error ?? "");
        return;
      }
      const { bill } = answer;
      if (bill.supplier && !supplier) setSupplier(bill.supplier);
      if (bill.billNumber && !billNumber) setBillNumber(bill.billNumber);
      const found: Line[] = [];
      const missing: string[] = [];
      for (const read of bill.lines) {
        const best = items.map((item) => ({ item, score: matchScore(read.name, [item.name, ...item.localNames]) })).sort((a, b) => b.score - a.score)[0];
        if (!best || best.score === 0) {
          missing.push(read.name);
          continue;
        }
        const unit = best.item.units.find((each) => each.name.toLowerCase() === read.unit.toLowerCase()) ?? best.item.units[best.item.units.length - 1];
        found.push(newLine(best.item, unit, String(Math.max(1, Math.round(read.quantity))), String(read.unitPrice)));
      }
      setLines((current) => [...current, ...found]);
      setReadNote(`${t.readHint}${missing.length ? ` — ${missing.join(", ")}` : ""}`);
    } catch {
      setReadNote(t.priceInvalid);
    } finally {
      setReading(false);
    }
  };

  return (
    <form action={action} className="stack">
      {(problem || state?.error) && <p className="notice error" role="alert">{problem || state?.error}</p>}
      <div className="seg-control three" role="tablist">
        {(["GODOWN", "SHOP_BILL", "OPENING"] as const).map((each) => (
          <button type="button" role="tab" key={each} aria-selected={kind === each} onClick={() => setKind(each)}>
            {t.kinds[each]}
          </button>
        ))}
      </div>
      <div className="card form-grid two">
        <label className="field">
          <span>{t.supplier}</span>
          <input name="supplier" list="suppliers" required maxLength={80} autoComplete="off" value={supplier} onChange={(event) => setSupplier(event.target.value)} />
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
        {kind !== "OPENING" && (
          <label className="field">
            <span>{t.billNumber}</span>
            <input
              value={billNumber}
              maxLength={40}
              onChange={(event) => {
                setBillNumber(event.target.value);
                setDuplicate(false);
              }}
            />
          </label>
        )}
        {kind === "SHOP_BILL" && (
          <label className="field">
            <span>{t.forShop}</span>
            <select name="shopId" required value={billShopId} onChange={(event) => setBillShopId(event.target.value)}>
              {shops.map((shop) => (
                <option key={shop.id} value={shop.id}>{shop.name}</option>
              ))}
            </select>
          </label>
        )}
      </div>

      {godown ? (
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
          {lowStockIds.length > 0 && (
            <button type="button" className="btn secondary small" onClick={addLowStock}>
              + {t.addLow} ({lowStockIds.length})
            </button>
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
                        change(line.key, { unitId: unit.id, price: costText(item, unit) || line.price });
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
      ) : (
        <label className="field cash">
          <span>{t.amount}</span>
          <div className="cash-input">
            <span aria-hidden="true">₹</span>
            <input inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} required />
          </div>
        </label>
      )}

      {kind !== "OPENING" && (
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
              <AccountSelect accounts={accounts} shopId={kind === "SHOP_BILL" ? billShopId || null : null} />
            </label>
          </div>
          <div className="row">
            <span className="muted">{t.due}</span>
            <strong className={due > 0 ? "due" : ""}>{formatMoney(Math.max(0, due))}</strong>
          </div>
        </div>
      )}

      {kind !== "OPENING" && (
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
          {readerOn && godown && photo && (
            <button type="button" className="btn secondary" disabled={reading} onClick={readPhoto}>{reading ? t.reading : t.readBill}</button>
          )}
          {readNote && <p className="notice warn">{readNote}</p>}
          <label className="field">
            <span>{t.note}</span>
            <input name="note" maxLength={500} />
          </label>
        </div>
      )}

      <div className="bottom-action owner">
        <button className={`btn block big${duplicate ? " danger-solid" : ""}`} disabled={pending || (godown && lines.length === 0)}>
          {pending ? "…" : duplicate ? t.saveAnyway : `${t.save} · ${formatMoney(total)}`}
        </button>
      </div>
    </form>
  );
}
