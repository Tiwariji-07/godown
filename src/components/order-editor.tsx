"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { deliveryDateFor, formatDay, formatTime } from "@/lib/dates";
import type { Dict, Lang } from "@/lib/i18n";
import { formatParts } from "@/lib/units";
import type { EditorItem, EditorLine, OrderInput, OrderView } from "@/server/orders";

type Quantities = Record<string, number>;
type Draft = { quantities: Quantities; cash: string; note: string };
type Status = { kind: "idle" } | { kind: "sending" } | { kind: "sent"; at: string } | { kind: "queued" } | { kind: "locked" } | { kind: "error"; message: string };

const key = (itemId: string, unitId: string) => `${itemId}:${unitId}`;
const draftKey = (shopId: string, date: string) => `godown:draft:${shopId}:${date}`;
const queueKey = (shopId: string, date: string) => `godown:queue:${shopId}:${date}`;

function readJson<T>(name: string): T | null {
  try {
    const value = localStorage.getItem(name);
    return value ? (JSON.parse(value) as T) : null;
  } catch {
    return null;
  }
}

function writeJson(name: string, value: unknown) {
  try {
    if (value === null) localStorage.removeItem(name);
    else localStorage.setItem(name, JSON.stringify(value));
  } catch {
    // Storage can be full or blocked. The order still works while the screen is open.
  }
}

const toQuantities = (lines: EditorLine[]) => Object.fromEntries(lines.map((line) => [key(line.itemId, line.unitId), line.quantity]));

function toInput(shopId: string, forDate: string, draft: Draft): OrderInput {
  const lines = Object.entries(draft.quantities)
    .filter(([, quantity]) => quantity > 0)
    .map(([id, quantity]) => {
      const [itemId, unitId] = id.split(":");
      return { itemId, unitId, quantity };
    });
  const cash = draft.cash.trim().replace(/,/g, "");
  return { shopId, forDate, note: draft.note, cashRupees: cash === "" ? null : Number(cash), lines };
}

const snapshot = (draft: Draft) => JSON.stringify([Object.entries(draft.quantities).filter(([, quantity]) => quantity > 0).sort(), draft.cash.trim(), draft.note.trim()]);

/**
 * The page can come from the phone's saved copy when there is no network. If that copy is for an
 * earlier day, start a new order for today's delivery date and offer the saved order as "last order".
 */
function freshView(view: OrderView, mode: "worker" | "owner"): OrderView {
  const today = deliveryDateFor();
  if (mode !== "worker" || view.forDate >= today) return view;
  return { ...view, forDate: today, lines: [], lastLines: view.lines.length ? view.lines : view.lastLines, note: "", cashRupees: null, sentAt: null, updatedAt: null, locked: false };
}

export function OrderEditor({ view: serverView, t, lang, mode }: { view: OrderView; t: Dict["order"]; lang: Lang; mode: "worker" | "owner" }) {
  const router = useRouter();
  const view = useMemo(() => freshView(serverView, mode), [serverView, mode]);
  const serverDraft: Draft = useMemo(() => ({ quantities: toQuantities(view.lines), cash: view.cashRupees == null ? "" : String(view.cashRupees), note: view.note }), [view]);

  const [draft, setDraft] = useState<Draft>(() => readJson<Draft>(draftKey(view.shopId, view.forDate)) ?? serverDraft);
  const [sent, setSent] = useState(() => (view.sentAt ? snapshot(serverDraft) : ""));
  const [status, setStatus] = useState<Status>(() => (readJson(queueKey(view.shopId, view.forDate)) ? { kind: "queued" } : view.locked && mode === "worker" ? { kind: "locked" } : view.sentAt ? { kind: "sent", at: view.sentAt } : { kind: "idle" }));
  const [units, setUnits] = useState<Record<string, string>>(() => {
    const lastUnit = new Map(view.lastLines.map((line) => [line.itemId, line.unitId]));
    return Object.fromEntries(view.items.map((item) => [item.id, view.lines.find((line) => line.itemId === item.id)?.unitId ?? lastUnit.get(item.id) ?? item.units[item.units.length - 1]?.id]));
  });
  const [search, setSearch] = useState("");
  const [onlyOrdered, setOnlyOrdered] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [problem, setProblem] = useState("");

  const locked = status.kind === "locked";
  const dirty = snapshot(draft) !== sent;

  useEffect(() => {
    writeJson(draftKey(view.shopId, view.forDate), dirty ? draft : null);
  }, [draft, dirty, view.shopId, view.forDate]);

  const send = useCallback(
    async (input: OrderInput) => {
      setStatus({ kind: "sending" });
      let response: Response;
      try {
        response = await fetch("/api/orders", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input) });
      } catch {
        writeJson(queueKey(input.shopId, input.forDate), input);
        setStatus({ kind: "queued" });
        return;
      }
      if (response.status === 401) {
        router.push("/login");
        return;
      }
      writeJson(queueKey(input.shopId, input.forDate), null);
      if (response.status === 409) {
        setStatus({ kind: "locked" });
        return;
      }
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { message?: string } | null;
        setStatus({ kind: "error", message: body?.message ?? t.failed });
        return;
      }
      const body = (await response.json()) as { sentAt: string };
      const quantities = Object.fromEntries(input.lines.map((line) => [key(line.itemId, line.unitId), line.quantity]));
      setSent(snapshot({ quantities, cash: input.cashRupees == null ? "" : String(input.cashRupees), note: input.note }));
      setStatus({ kind: "sent", at: body.sentAt });
      setReviewing(false);
      if (mode === "owner") router.refresh();
    },
    [mode, router, t.failed],
  );

  // Send an order that waited on the phone, now and each time the network returns.
  useEffect(() => {
    const retry = () => {
      const queued = readJson<OrderInput>(queueKey(view.shopId, view.forDate));
      if (queued && navigator.onLine) void send(queued);
    };
    const timer = setTimeout(retry, 0);
    window.addEventListener("online", retry);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("online", retry);
    };
  }, [send, view.shopId, view.forDate]);

  const setQuantity = (itemId: string, unitId: string, quantity: number) => {
    setProblem("");
    setDraft((current) => ({ ...current, quantities: { ...current.quantities, [key(itemId, unitId)]: Math.max(0, Math.min(9999, quantity)) } }));
  };

  const copyLast = () => {
    const known = new Set(view.items.flatMap((item) => item.units.map((unit) => key(item.id, unit.id))));
    const lines = view.lastLines.filter((line) => known.has(key(line.itemId, line.unitId)));
    setDraft((current) => ({ ...current, quantities: toQuantities(lines) }));
    setUnits((current) => ({ ...current, ...Object.fromEntries(lines.map((line) => [line.itemId, line.unitId])) }));
  };

  const partsOf = (item: EditorItem) => item.units.map((unit) => ({ unitName: unit.name, factor: unit.factor, quantity: draft.quantities[key(item.id, unit.id)] ?? 0 }));
  const ordered = view.items.filter((item) => partsOf(item).some((part) => part.quantity > 0));
  const needle = search.trim().toLowerCase();
  const shown = (onlyOrdered ? ordered : view.items).filter((item) => !needle || [item.name, ...item.localNames].some((name) => name.toLowerCase().includes(needle)));

  const openReview = () => {
    if (ordered.length === 0) return setProblem(t.nothingOrdered);
    setReviewing(true);
  };

  const confirm = () => {
    const cash = draft.cash.trim().replace(/,/g, "");
    if (mode === "worker" && !/^\d{1,9}$/.test(cash)) return setProblem(t.cashInvalid);
    if (cash !== "" && !/^\d{1,9}$/.test(cash)) return setProblem(t.cashInvalid);
    setProblem("");
    void send(toInput(view.shopId, view.forDate, draft));
  };

  const statusLine = () => {
    if (status.kind === "locked") return <p className="notice warn">{t.locked}</p>;
    if (status.kind === "queued") return <p className="notice warn">{t.savedOffline}</p>;
    if (status.kind === "error") return <p className="notice error">{status.message}</p>;
    if (dirty) return <p className="notice warn">{t.notSent}</p>;
    if (status.kind === "sent") return <p className="notice">{t.sentAt} {formatTime(new Date(status.at), lang)}</p>;
    return null;
  };

  if (view.items.length === 0) return <p className="notice warn">{t.noItems}</p>;

  if (reviewing) {
    return (
      <div className="stack">
        <div className="row">
          <h1>{t.review}</h1>
          <button className="btn secondary small" onClick={() => setReviewing(false)}>← {t.items}</button>
        </div>
        <div className="card">
          <ul className="review">
            {ordered.map((item) => (
              <li key={item.id}>
                <span>{item.name}</span>
                <strong>{formatParts(partsOf(item))}</strong>
              </li>
            ))}
          </ul>
        </div>
        <label className="field cash">
          <span>{t.cash}</span>
          <input inputMode="numeric" pattern="[0-9]*" placeholder="₹" value={draft.cash} onChange={(event) => setDraft({ ...draft, cash: event.target.value })} />
          <small>{t.cashHint}</small>
        </label>
        <label className="field">
          <span>{t.note}</span>
          <textarea value={draft.note} maxLength={500} onChange={(event) => setDraft({ ...draft, note: event.target.value })} />
        </label>
        {problem && <p className="notice error" role="alert">{problem}</p>}
        {statusLine()}
        <button className="btn block" style={{ minHeight: 54, fontSize: 18 }} disabled={status.kind === "sending" || locked} onClick={confirm}>
          {status.kind === "sending" ? t.sending : t.send}
        </button>
      </div>
    );
  }

  return (
    <>
      <div className="page-head">
        <h1>
          {t.title} {formatDay(view.forDate, lang)}
        </h1>
        {view.lastLines.length > 0 ? (
          <button className="btn secondary small" disabled={locked} onClick={copyLast}>{t.copyLast}</button>
        ) : (
          <span className="muted">{t.noLast}</span>
        )}
      </div>
      {statusLine()}
      <div className="order-tools">
        <input type="search" placeholder={t.search} value={search} onChange={(event) => setSearch(event.target.value)} />
        <div className="seg">
          <button aria-pressed={!onlyOrdered} onClick={() => setOnlyOrdered(false)}>{t.allItems}</button>
          <button aria-pressed={onlyOrdered} onClick={() => setOnlyOrdered(true)}>
            {t.onlyOrdered} ({ordered.length})
          </button>
        </div>
      </div>
      <div className="grid">
        {shown.map((item) => {
          const unitId = units[item.id] ?? item.units[0]?.id;
          const quantity = draft.quantities[key(item.id, unitId)] ?? 0;
          const summary = formatParts(partsOf(item));
          return (
            <div key={item.id} className={`tile${summary ? " on" : ""}`}>
              <div className="photo">
                {/* eslint-disable-next-line @next/next/no-img-element -- small photos from our own API, already resized. */}
                {item.photoUrl ? <img src={item.photoUrl} alt="" loading="lazy" /> : <span className="initials">{item.name.slice(0, 2).toUpperCase()}</span>}
              </div>
              <div className="name">
                {item.name}
                {item.localNames.length > 0 && <span className="alias">{item.localNames.join(", ")}</span>}
              </div>
              {item.units.length > 1 && (
                <div className="units">
                  {item.units.map((unit) => (
                    <button key={unit.id} aria-pressed={unit.id === unitId} onClick={() => setUnits({ ...units, [item.id]: unit.id })}>
                      {unit.name}
                    </button>
                  ))}
                </div>
              )}
              <div className="stepper">
                <button aria-label="−" disabled={locked || quantity === 0} onClick={() => setQuantity(item.id, unitId, quantity - 1)}>−</button>
                <input
                  inputMode="numeric"
                  pattern="[0-9]*"
                  aria-label={`${item.name} ${item.units.find((unit) => unit.id === unitId)?.name ?? ""}`}
                  value={quantity || ""}
                  placeholder="0"
                  disabled={locked}
                  onChange={(event) => setQuantity(item.id, unitId, Number(event.target.value.replace(/\D/g, "")) || 0)}
                />
                <button aria-label="+" disabled={locked} onClick={() => setQuantity(item.id, unitId, quantity + 1)}>+</button>
              </div>
              <div className="summary">{summary || (item.units.length === 1 ? item.units[0].name : "")}</div>
            </div>
          );
        })}
      </div>
      <div className="sendbar">
        <div className="sendbar-inner">
          <div>
            <strong>{ordered.length}</strong> {t.items}
            {problem && <div className="muted" style={{ color: "var(--red)" }}>{problem}</div>}
          </div>
          <button className="btn" disabled={locked} onClick={openReview}>{t.review} →</button>
        </div>
      </div>
    </>
  );
}
