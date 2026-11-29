"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { deliveryDateFor, formatDay, formatTime, formatWeekday } from "@/lib/dates";
import { fill, type Dict, type Lang } from "@/lib/i18n";
import { formatRupees } from "@/lib/money";
import { matchScore } from "@/lib/search";
import { formatParts } from "@/lib/units";
import type { EditorItem, EditorLine, OrderInput, OrderView } from "@/server/orders";

type Quantities = Record<string, number>;
type Draft = { quantities: Quantities; cash: string; note: string };
type Status = { kind: "idle" } | { kind: "sending" } | { kind: "sent"; at: string } | { kind: "queued" } | { kind: "locked" } | { kind: "error"; message: string };
type Screen = "items" | "review" | "done";

const key = (itemId: string, unitId: string) => `${itemId}:${unitId}`;
const draftKey = (shopId: string, date: string) => `godown:draft:${shopId}:${date}`;
const queueKey = (shopId: string, date: string) => `godown:queue:${shopId}:${date}`;
const ORDERED = "\u0000ordered";
const ALL = "\u0000all";
const REVIEW_PREVIEW = 3;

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
const cleanCash = (value: string) => value.trim().replace(/[,\s₹]/g, "");

function toInput(shopId: string, forDate: string, draft: Draft): OrderInput {
  const lines = Object.entries(draft.quantities)
    .filter(([, quantity]) => quantity > 0)
    .map(([id, quantity]) => {
      const [itemId, unitId] = id.split(":");
      return { itemId, unitId, quantity };
    });
  const cash = cleanCash(draft.cash);
  return { shopId, forDate, note: draft.note, cashRupees: cash === "" ? null : Number(cash), lines };
}

const snapshot = (draft: Draft) => JSON.stringify([Object.entries(draft.quantities).filter(([, quantity]) => quantity > 0).sort(), cleanCash(draft.cash), draft.note.trim()]);

/**
 * The page can come from the phone's saved copy when there is no network. If that copy is for an
 * earlier day, start a new order for today's delivery date and offer the saved order as "last order".
 */
function freshView(view: OrderView, mode: "worker" | "owner"): OrderView {
  const today = deliveryDateFor();
  if (mode !== "worker" || view.forDate >= today) return view;
  const hasLines = view.lines.length > 0;
  return { ...view, forDate: today, lines: [], lastLines: hasLines ? view.lines : view.lastLines, lastForDate: hasLines ? view.forDate : view.lastForDate, note: "", cashRupees: null, sentAt: null, updatedAt: null, locked: false };
}

/** A soft background colour for each category, the same on every phone. */
function categoryTint(category: string) {
  let hash = 0;
  for (const letter of category) hash = (hash * 31 + letter.charCodeAt(0)) % 360;
  return category ? `oklch(90% 0.06 ${hash})` : undefined;
}

const vibrate = () => {
  try {
    navigator.vibrate?.(8);
  } catch {
    // Not all phones allow it.
  }
};

export function OrderEditor({ view: serverView, t, lang, mode }: { view: OrderView; t: Dict["order"]; lang: Lang; mode: "worker" | "owner" }) {
  const router = useRouter();
  const view = useMemo(() => freshView(serverView, mode), [serverView, mode]);
  const serverDraft: Draft = useMemo(() => ({ quantities: toQuantities(view.lines), cash: view.cashRupees == null ? "" : String(view.cashRupees), note: view.note }), [view]);

  const [draft, setDraft] = useState<Draft>(() => readJson<Draft>(draftKey(view.shopId, view.forDate)) ?? serverDraft);
  const [sent, setSent] = useState(() => (view.sentAt ? snapshot(serverDraft) : ""));
  const [status, setStatus] = useState<Status>(() => (readJson(queueKey(view.shopId, view.forDate)) ? { kind: "queued" } : view.locked && mode === "worker" ? { kind: "locked" } : view.sentAt ? { kind: "sent", at: view.sentAt } : { kind: "idle" }));
  const [screen, setScreen] = useState<Screen>(() => {
    if (mode !== "worker") return "items";
    const unchanged = !readJson(draftKey(view.shopId, view.forDate));
    return view.locked || readJson(queueKey(view.shopId, view.forDate)) || (view.sentAt && unchanged) ? "done" : "items";
  });
  const [units, setUnits] = useState<Record<string, string>>(() => {
    const lastUnit = new Map(view.lastLines.map((line) => [line.itemId, line.unitId]));
    return Object.fromEntries(view.items.map((item) => [item.id, view.lines.find((line) => line.itemId === item.id)?.unitId ?? lastUnit.get(item.id) ?? item.units[item.units.length - 1]?.id]));
  });
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState(ALL);
  const [showAll, setShowAll] = useState(false);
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
        if (mode === "worker") setScreen("done");
        return;
      }
      if (response.status === 401) {
        router.push("/login");
        return;
      }
      writeJson(queueKey(input.shopId, input.forDate), null);
      if (response.status === 409) {
        setStatus({ kind: "locked" });
        setScreen("done");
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
      if (mode === "worker") setScreen("done");
      else {
        setScreen("items");
        router.refresh();
      }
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
    setFilter(ORDERED);
    vibrate();
  };

  const partsOf = (item: EditorItem) => item.units.map((unit) => ({ unitName: unit.name, factor: unit.factor, quantity: draft.quantities[key(item.id, unit.id)] ?? 0 }));
  const ordered = view.items.filter((item) => partsOf(item).some((part) => part.quantity > 0));
  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of view.items) if (item.category) counts.set(item.category, (counts.get(item.category) ?? 0) + 1);
    return [...counts.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [view.items]);

  const shown = (() => {
    const base = filter === ORDERED ? ordered : filter === ALL ? view.items : view.items.filter((item) => item.category === filter);
    if (!search.trim()) return base;
    // A search looks in all items, so a worker never misses an item because of a chip.
    return view.items
      .map((item) => ({ item, score: matchScore(search, [item.name, ...item.localNames]) }))
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score)
      .map((entry) => entry.item);
  })();

  const openReview = () => {
    if (ordered.length === 0) return setProblem(t.nothingOrdered);
    setShowAll(false);
    setScreen("review");
    window.scrollTo(0, 0);
  };

  const confirm = () => {
    const cash = cleanCash(draft.cash);
    if ((mode === "worker" || cash !== "") && !/^\d{1,9}$/.test(cash)) return setProblem(t.cashInvalid);
    setProblem("");
    void send(toInput(view.shopId, view.forDate, draft));
  };

  if (view.items.length === 0) return <p className="notice warn">{t.noItems}</p>;

  const cashText = (() => {
    const cash = cleanCash(draft.cash);
    return /^\d+$/.test(cash) ? formatRupees(Number(cash) * 100) : "—";
  })();

  if (screen === "done") {
    const tone = status.kind === "locked" ? "muted" : status.kind === "queued" ? "warn" : "good";
    const title = status.kind === "locked" ? t.lockedTitle : status.kind === "queued" ? t.queuedTitle : t.sentTitle;
    const body =
      status.kind === "locked" ? t.locked : status.kind === "queued" ? t.queuedBody : status.kind === "sent" ? `${formatTime(new Date(status.at), lang)} · ${t.godownHas}` : t.godownHas;
    return (
      <div className="done-screen">
        <div className={`done-mark ${tone}`} aria-hidden="true">{status.kind === "locked" ? "■" : status.kind === "queued" ? "…" : "✓"}</div>
        <h1>{title}</h1>
        <p className="muted">{body}</p>
        <div className="card summary-card">
          <div className="line">
            <span>{t.itemsTitle}</span>
            <strong>{ordered.length}</strong>
          </div>
          <div className="line">
            <span>{t.cashShort}</span>
            <strong>{cashText}</strong>
          </div>
          <div className="line">
            <span>{t.delivery}</span>
            <strong>{formatDay(view.forDate, lang)}</strong>
          </div>
        </div>
        {!locked && (
          <>
            <p className="muted">{t.changeUntil}</p>
            <button className="btn secondary block" onClick={() => setScreen("items")}>{t.changeOrder}</button>
          </>
        )}
      </div>
    );
  }

  if (screen === "review") {
    const list = showAll ? ordered : ordered.slice(0, REVIEW_PREVIEW);
    return (
      <div className="stack review-screen">
        <div className="row">
          <button className="link-button" onClick={() => setScreen("items")}>← {t.itemsTitle}</button>
          <span className="muted">{t.step2}</span>
        </div>
        <h1>{t.review}</h1>
        <div className="card">
          <ul className="review">
            {list.map((item) => (
              <li key={item.id}>
                <span>{item.name}</span>
                <strong>{formatParts(partsOf(item))}</strong>
              </li>
            ))}
            {!showAll && ordered.length > REVIEW_PREVIEW && (
              <li>
                <span className="muted">
                  + {ordered.length - REVIEW_PREVIEW} {t.moreItems}
                </span>
                <button className="link-button" onClick={() => setShowAll(true)}>{t.showAll}</button>
              </li>
            )}
          </ul>
        </div>
        <label className="field cash">
          <span>{t.cash}</span>
          <small>{t.cashHint}</small>
          <div className="cash-input">
            <span aria-hidden="true">₹</span>
            <input inputMode="numeric" pattern="[0-9]*" autoComplete="off" value={draft.cash} onChange={(event) => setDraft({ ...draft, cash: event.target.value })} />
          </div>
        </label>
        <label className="field">
          <span>{t.note}</span>
          <textarea value={draft.note} maxLength={500} rows={2} onChange={(event) => setDraft({ ...draft, note: event.target.value })} />
        </label>
        {problem && <p className="notice error" role="alert">{problem}</p>}
        {status.kind === "error" && <p className="notice error" role="alert">{status.message}</p>}
        <div className="bottom-action">
          <button className="btn block big" disabled={status.kind === "sending" || locked} onClick={confirm}>
            {status.kind === "sending" ? t.sending : t.send}
          </button>
        </div>
      </div>
    );
  }

  const barState = (() => {
    if (status.kind === "queued") return <span className="bar-state warn">{t.queuedTitle}</span>;
    if (status.kind === "locked") return <span className="bar-state">{t.lockedTitle}</span>;
    if (dirty) return <span className="bar-state warn">{t.notSent}</span>;
    if (status.kind === "sent") return <span className="bar-state good">{t.sentShort} {formatTime(new Date(status.at), lang)}</span>;
    return null;
  })();

  return (
    <>
      <div className="page-head">
        <h1>
          {t.title} {formatDay(view.forDate, lang)}
        </h1>
        {mode === "worker" && <span className="pill warn">{t.packingAt}</span>}
      </div>
      {status.kind === "error" && <p className="notice error" role="alert">{status.message}</p>}
      {ordered.length === 0 && view.lastLines.length > 0 && !locked && (
        <div className="copy-card">
          <div>
            <strong>{fill(t.sameAs, { day: view.lastForDate ? formatWeekday(view.lastForDate, lang) : "" })}</strong>
            <span>
              {new Set(view.lastLines.map((line) => line.itemId)).size} {t.items}
            </span>
          </div>
          <button className="btn" onClick={copyLast}>{t.copy}</button>
        </div>
      )}
      <div className="order-tools">
        <input type="search" placeholder={t.search} value={search} onChange={(event) => setSearch(event.target.value)} aria-label={t.search} />
        <div className="chips" role="toolbar">
          <button className="chip" aria-pressed={filter === ALL && !search} onClick={() => { setFilter(ALL); setSearch(""); }}>
            {t.all} <b>{view.items.length}</b>
          </button>
          <button className="chip" aria-pressed={filter === ORDERED && !search} onClick={() => { setFilter(ORDERED); setSearch(""); }}>
            {t.ordered} <b>{ordered.length}</b>
          </button>
          {categories.map(([name, count]) => (
            <button key={name} className="chip" aria-pressed={filter === name && !search} onClick={() => { setFilter(name); setSearch(""); }}>
              {name} <b>{count}</b>
            </button>
          ))}
        </div>
      </div>
      {shown.length === 0 && <p className="muted" style={{ textAlign: "center", padding: 24 }}>{t.noMatch}</p>}
      <div className="grid">
        {shown.map((item) => {
          const unitId = units[item.id] ?? item.units[0]?.id;
          const unit = item.units.find((each) => each.id === unitId);
          const quantity = draft.quantities[key(item.id, unitId)] ?? 0;
          const summary = formatParts(partsOf(item));
          return (
            <div key={item.id} className={`tile${summary ? " on" : ""}`}>
              <button
                className="photo"
                disabled={locked}
                aria-label={`${t.add} 1 ${unit?.name ?? ""} ${item.name}`}
                onClick={() => {
                  setQuantity(item.id, unitId, quantity + 1);
                  vibrate();
                }}
              >
                {item.photoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element -- small photos from our own API, already resized.
                  <img src={item.photoUrl} alt="" loading="lazy" />
                ) : (
                  <span className="initials" style={{ background: categoryTint(item.category) }}>
                    {item.name.slice(0, 2).toUpperCase()}
                  </span>
                )}
              </button>
              {summary && <span className="badge" aria-hidden="true">{quantity > 0 ? quantity : "✓"}</span>}
              <div className="name">
                {item.name}
                <span className="alias">{item.localNames.join(", ") || " "}</span>
              </div>
              {item.units.length > 1 && (
                <div className="units" role="group">
                  {item.units.map((each) => (
                    <button key={each.id} aria-pressed={each.id === unitId} onClick={() => setUnits({ ...units, [item.id]: each.id })}>
                      {each.name}
                    </button>
                  ))}
                </div>
              )}
              <div className="stepper">
                <button className="minus" aria-label={`− ${item.name}`} disabled={locked || quantity === 0} onClick={() => setQuantity(item.id, unitId, quantity - 1)}>−</button>
                <input
                  inputMode="numeric"
                  pattern="[0-9]*"
                  aria-label={`${item.name} ${unit?.name ?? ""}`}
                  value={quantity || ""}
                  placeholder="0"
                  disabled={locked}
                  onChange={(event) => setQuantity(item.id, unitId, Number(event.target.value.replace(/\D/g, "")) || 0)}
                />
                <button aria-label={`+ ${item.name}`} disabled={locked} onClick={() => { setQuantity(item.id, unitId, quantity + 1); vibrate(); }}>+</button>
              </div>
              <div className="summary">{summary || (item.units.length === 1 ? item.units[0].name : " ")}</div>
            </div>
          );
        })}
      </div>
      <div className="sendbar">
        <div className="sendbar-inner">
          <div className="bar-text">
            <strong>
              {ordered.length} {ordered.length === 1 ? t.item : t.items}
            </strong>
            {problem ? <span className="bar-state bad">{problem}</span> : barState}
          </div>
          <button className="btn" disabled={locked} onClick={openReview}>{t.review} →</button>
        </div>
      </div>
    </>
  );
}
