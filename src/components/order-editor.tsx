"use client";

import { useCallback, useEffect, useEffectEvent, useMemo, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { deliveryDateFor, formatDay, formatTime, formatWeekday } from "@/lib/dates";
import { fill, type Dict, type Lang } from "@/lib/i18n";
import { readJson, useStoredJson, writeJson } from "@/lib/local-store";
import { formatRupees } from "@/lib/money";
import { enqueue, flush, queueKey, type SendOutcome } from "@/lib/order-queue";
import { matchScore } from "@/lib/search";
import { formatParts } from "@/lib/units";
import type { EditorItem, EditorLine, OrderInput, OrderView } from "@/server/orders";
import { ItemTile } from "./item-tile";

type Quantities = Record<string, number>;
type Draft = { quantities: Quantities; cash: string; note: string };
type Status = { kind: "idle" } | { kind: "sending" } | { kind: "sent"; at: string } | { kind: "locked" } | { kind: "error"; message: string };
type Screen = "items" | "review" | "done";
type Confirmed = { forDate: string; draft: Draft; at: string | null };

const key = (itemId: string, unitId: string) => `${itemId}:${unitId}`;
const draftKey = (shopId: string, date: string) => `godown:draft:${shopId}:${date}`;
const ORDERED = "\u0000ordered";
const ALL = "\u0000all";
const REVIEW_PREVIEW = 3;
const noSubscribe = () => () => {};

const toQuantities = (lines: EditorLine[]) => Object.fromEntries(lines.map((line) => [key(line.itemId, line.unitId), line.quantity]));
const cleanCash = (value: string) => value.trim().replace(/[,\s₹]/g, "");
const inputToDraft = (input: OrderInput): Draft => ({ quantities: toQuantities(input.lines), cash: input.cashRupees == null ? "" : String(input.cashRupees), note: input.note });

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
function freshView(view: OrderView, mode: "worker" | "owner", today: string): OrderView {
  if (mode !== "worker" || view.forDate >= today) return view;
  const hasLines = view.lines.length > 0;
  return { ...view, forDate: today, lines: [], lastLines: hasLines ? view.lines : view.lastLines, lastForDate: hasLines ? view.forDate : view.lastForDate, note: "", cashRupees: null, sentAt: null, updatedAt: null, locked: false };
}

/**
 * The order screen. It renders on the server with the server's data; the phone's saved draft and
 * queue come in through useSyncExternalStore after the first render. Writes to the phone happen in
 * the event handlers. The only effect sends queued orders when the page opens and when the network returns.
 */
export function OrderEditor({ view: serverView, t, lang, mode }: { view: OrderView; t: Dict["order"]; lang: Lang; mode: "worker" | "owner" }) {
  const router = useRouter();
  // The phone's delivery date. On the server and in the first render it is the server's date.
  const today = useSyncExternalStore(noSubscribe, () => deliveryDateFor(), () => serverView.forDate);
  const view = useMemo(() => freshView(serverView, mode, today), [serverView, mode, today]);
  const storageKey = draftKey(view.shopId, view.forDate);
  const myQueueKey = queueKey(view.shopId, view.forDate);

  const [override, setOverride] = useState<Confirmed | null>(null);
  const confirmed = useMemo<Confirmed>(
    () => (override?.forDate === view.forDate ? override : { forDate: view.forDate, draft: { quantities: toQuantities(view.lines), cash: view.cashRupees == null ? "" : String(view.cashRupees), note: view.note }, at: view.sentAt }),
    [override, view],
  );
  const confirmedSnapshot = confirmed.at ? snapshot(confirmed.draft) : "";

  const [stored] = useStoredJson<Draft>(storageKey);
  const [queued] = useStoredJson<unknown>(myQueueKey);
  const draft = stored ?? confirmed.draft;
  const dirty = snapshot(draft) !== confirmedSnapshot;

  const [status, setStatus] = useState<Status>(() => (view.locked && mode === "worker" ? { kind: "locked" } : view.sentAt ? { kind: "sent", at: view.sentAt } : { kind: "idle" }));
  const [chosenScreen, setChosenScreen] = useState<Screen | null>(null);
  const [notSavedOnPhone, setNotSavedOnPhone] = useState(false);
  const [units, setUnits] = useState<Record<string, string>>(() => {
    const lastUnit = new Map(view.lastLines.map((line) => [line.itemId, line.unitId]));
    return Object.fromEntries(view.items.map((item) => [item.id, view.lines.find((line) => line.itemId === item.id)?.unitId ?? lastUnit.get(item.id) ?? item.units[item.units.length - 1]?.id]));
  });
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState(ALL);
  const [showAll, setShowAll] = useState(false);
  const [problem, setProblem] = useState("");

  const locked = status.kind === "locked";
  const isQueued = queued !== null && status.kind !== "sending";
  // With no choice made, a worker who has nothing new to send sees the result screen.
  const autoScreen: Screen = mode === "worker" && (locked || isQueued || (confirmed.at && !dirty)) ? "done" : "items";
  const screen = chosenScreen ?? autoScreen;

  /** Changes the draft and keeps it on the phone. A draft equal to the confirmed order is removed. */
  const updateDraft = useCallback(
    (change: (current: Draft) => Draft) => {
      const next = change(readJson<Draft>(storageKey) ?? confirmed.draft);
      const saved = writeJson(storageKey, snapshot(next) === confirmedSnapshot ? null : next);
      setNotSavedOnPhone(!saved);
    },
    [storageKey, confirmed, confirmedSnapshot],
  );

  const onQuantity = useCallback(
    (itemId: string, unitId: string, quantity: number) => {
      setProblem("");
      updateDraft((current) => ({ ...current, quantities: { ...current.quantities, [key(itemId, unitId)]: Math.max(0, Math.min(9999, quantity)) } }));
    },
    [updateDraft],
  );
  const onUnit = useCallback((itemId: string, unitId: string) => setUnits((current) => ({ ...current, [itemId]: unitId })), []);

  const applyOutcomes = (outcomes: SendOutcome[]) => {
    const mine = outcomes.find((outcome) => outcome.key === myQueueKey);
    if (!mine) return;
    switch (mine.outcome) {
      case "sent": {
        const sentDraft = inputToDraft(mine.input);
        setOverride({ forDate: mine.input.forDate, draft: sentDraft, at: mine.sentAt });
        // Remove the saved draft only if the worker did not change it while the order was on the way.
        const current = readJson<Draft>(storageKey);
        if (current && snapshot(current) === snapshot(sentDraft)) writeJson(storageKey, null);
        setStatus({ kind: "sent", at: mine.sentAt });
        if (mode === "worker") setChosenScreen("done");
        else {
          setChosenScreen("items");
          router.refresh();
        }
        return;
      }
      case "locked":
        setStatus({ kind: "locked" });
        setChosenScreen("done");
        return;
      case "rejected":
        setStatus({ kind: "error", message: mine.message || t.failed });
        return;
      case "login":
        router.push("/login");
        return;
      case "offline":
      case "retry":
        setStatus({ kind: "idle" });
        if (mode === "worker") setChosenScreen("done");
    }
  };

  // Send queued orders when the page opens, when the network returns, and when the app comes back to the front.
  const onOutcomes = useEffectEvent(applyOutcomes);
  useEffect(() => {
    let alive = true;
    const run = () => {
      if (!navigator.onLine) return;
      void flush(view.shopId).then((outcomes) => {
        if (alive) onOutcomes(outcomes);
      });
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") run();
    };
    run();
    window.addEventListener("online", run);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      alive = false;
      window.removeEventListener("online", run);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [view.shopId]);

  const send = async (input: OrderInput) => {
    setStatus({ kind: "sending" });
    // The order is kept on the phone first, so a lost network or a closed app loses nothing.
    setNotSavedOnPhone(!enqueue(input));
    applyOutcomes(await flush(input.shopId));
  };

  const copyLast = () => {
    const known = new Set(view.items.flatMap((item) => item.units.map((unit) => key(item.id, unit.id))));
    const lines = view.lastLines.filter((line) => known.has(key(line.itemId, line.unitId)));
    updateDraft((current) => ({ ...current, quantities: toQuantities(lines) }));
    setUnits((current) => ({ ...current, ...Object.fromEntries(lines.map((line) => [line.itemId, line.unitId])) }));
    setFilter(ORDERED);
  };

  const quantitiesOf = (item: EditorItem) => item.units.map((unit) => draft.quantities[key(item.id, unit.id)] ?? 0);
  const ordered = view.items.filter((item) => quantitiesOf(item).some((quantity) => quantity > 0));
  const partsOf = (item: EditorItem) => item.units.map((unit) => ({ unitName: unit.name, factor: unit.factor, quantity: draft.quantities[key(item.id, unit.id)] ?? 0 }));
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
    setChosenScreen("review");
    window.scrollTo(0, 0);
  };

  const confirm = () => {
    const cash = cleanCash(draft.cash);
    if ((mode === "worker" || cash !== "") && !/^\d{1,9}$/.test(cash)) return setProblem(t.cashInvalid);
    setProblem("");
    void send(toInput(view.shopId, view.forDate, draft));
  };

  if (view.items.length === 0) return <p className="notice warn">{t.noItems}</p>;

  const storageNotice = notSavedOnPhone && <p className="notice warn">{t.notSavedOnPhone}</p>;
  const cashText = (() => {
    const cash = cleanCash(draft.cash);
    return /^\d+$/.test(cash) ? formatRupees(Number(cash) * 100) : "—";
  })();

  if (screen === "done") {
    const tone = locked ? "muted" : isQueued ? "warn" : "good";
    const title = locked ? t.lockedTitle : isQueued ? t.queuedTitle : t.sentTitle;
    const body = locked ? t.locked : isQueued ? t.queuedBody : confirmed.at ? `${formatTime(new Date(confirmed.at), lang)} · ${t.godownHas}` : t.godownHas;
    return (
      <div className="done-screen">
        <div className={`done-mark ${tone}`} aria-hidden="true">{locked ? "■" : isQueued ? "…" : "✓"}</div>
        <h1>{title}</h1>
        <p className="muted">{body}</p>
        {storageNotice}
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
            <button className="btn secondary block" onClick={() => setChosenScreen("items")}>{t.changeOrder}</button>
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
          <button className="link-button" onClick={() => setChosenScreen("items")}>← {t.itemsTitle}</button>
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
            <input inputMode="numeric" pattern="[0-9]*" autoComplete="off" value={draft.cash} onChange={(event) => updateDraft((current) => ({ ...current, cash: event.target.value }))} />
          </div>
        </label>
        <label className="field">
          <span>{t.note}</span>
          <textarea value={draft.note} maxLength={500} rows={2} onChange={(event) => updateDraft((current) => ({ ...current, note: event.target.value }))} />
        </label>
        {storageNotice}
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
    if (isQueued) return <span className="bar-state warn">{t.queuedTitle}</span>;
    if (locked) return <span className="bar-state">{t.lockedTitle}</span>;
    if (dirty) return <span className="bar-state warn">{t.notSent}</span>;
    if (confirmed.at) return <span className="bar-state good">{t.sentShort} {formatTime(new Date(confirmed.at), lang)}</span>;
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
      {storageNotice}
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
        {shown.map((item) => (
          <ItemTile
            key={item.id}
            item={item}
            quantities={quantitiesOf(item).join(",")}
            unitId={units[item.id] ?? item.units[0]?.id}
            locked={locked}
            t={t}
            onQuantity={onQuantity}
            onUnit={onUnit}
          />
        ))}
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
