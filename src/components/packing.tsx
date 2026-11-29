"use client";

import Link from "next/link";
import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { deliverAction, setPackedAction, undoDeliverAction } from "@/app/actions";
import { fill, type Dict } from "@/lib/i18n";
import { SubmitButton } from "./submit-button";

type Texts = Dict["pick"];
export type PackLine = { id: string; itemName: string; rack: string; unitName: string; quantity: number; packed: number | null; version: number };

/**
 * One shop's bag. Each tick saves the packed quantity of that line in the database; the screen
 * shows the change at once and the server answer carries the new version. Another phone's change
 * shows within 15 s or when this phone comes back to the app.
 */
export function PackOneShop({ date, orderId, shopName, note, delivered, lines, next, t }: {
  date: string;
  orderId: string;
  shopName: string;
  note: string;
  delivered: boolean;
  lines: PackLine[];
  next: { shopId: string; shopName: string } | null;
  t: Texts;
}) {
  const router = useRouter();
  const [overrides, setOverrides] = useState<Record<string, { packed: number | null; version: number }>>({});
  const [pending, setPending] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [problem, setProblem] = useState("");
  const [deliverState, deliver, delivering] = useActionState(deliverAction, undefined);

  // Show the other phone's ticks: refresh every 15 s and when the app comes back to the front.
  useEffect(() => {
    if (delivered) return;
    const refresh = () => router.refresh();
    const timer = setInterval(refresh, 15_000);
    const onVisible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [delivered, router]);

  // A local change wins until the database has the same or a newer version (for example from another phone).
  const current = (line: PackLine) => {
    const local = overrides[line.id];
    return local && local.version >= line.version ? local : { packed: line.packed, version: line.version };
  };

  const save = async (line: PackLine, packed: number | null) => {
    if (pending) return;
    const before = current(line);
    setPending(line.id);
    setProblem("");
    setOverrides((all) => ({ ...all, [line.id]: { packed, version: before.version } }));
    try {
      const answer = await setPackedAction(line.id, packed, before.version);
      if (answer?.error) {
        setProblem(answer.error);
        setOverrides((all) => {
          const rest = { ...all };
          delete rest[line.id];
          return rest;
        });
        router.refresh();
      } else if (answer?.version !== undefined) {
        setOverrides((all) => ({ ...all, [line.id]: { packed, version: answer.version! } }));
      }
    } catch {
      setProblem(t.notPacked);
      setOverrides((all) => ({ ...all, [line.id]: before }));
    } finally {
      setPending(null);
    }
  };

  const packedCount = lines.filter((line) => current(line).packed !== null).length;
  const finished = packedCount === lines.length;

  // Group the lines under their rack. The list is already sorted by rack.
  const racks: { rack: string; lines: PackLine[] }[] = [];
  for (const line of lines) {
    const last = racks[racks.length - 1];
    if (last && last.rack === line.rack) last.lines.push(line);
    else racks.push({ rack: line.rack, lines: [line] });
  }

  return (
    <div className="stack">
      <div className="row">
        <Link prefetch={false} href={`/owner/pick?date=${date}`} className="btn secondary small">← {t.allShops}</Link>
      </div>
      <h1>{shopName}</h1>
      {note && <p className="notice warn">“{note}”</p>}
      {problem && <p className="notice error" role="alert">{problem}</p>}
      <div className="pick-progress">
        <strong>{fill(t.itemsPacked, { done: packedCount, total: lines.length })}</strong>
        <div className="progress light" role="progressbar" aria-valuemin={0} aria-valuemax={lines.length} aria-valuenow={packedCount}>
          <div style={{ width: `${lines.length ? (packedCount / lines.length) * 100 : 0}%` }} />
        </div>
      </div>
      {racks.map((group) => (
        <section key={group.rack || "none"} className="pick-rack">
          <h2>{group.rack ? `${t.rack} ${group.rack}` : t.noRack}</h2>
          {group.lines.map((line) => {
            const state = current(line);
            const done = state.packed !== null;
            const differs = done && state.packed !== line.quantity;
            return (
              <div key={line.id} className={`pack-line${done ? " done" : ""}${differs ? " differs" : ""}`}>
                <button className="pick-row" aria-pressed={done} disabled={delivered || pending === line.id} onClick={() => save(line, done ? null : line.quantity)}>
                  <span className="tick" aria-hidden="true">{done ? "✓" : ""}</span>
                  <span className="pick-main">
                    <span className="pick-name">{line.itemName}</span>
                    {differs && (
                      <span className="pick-shops">
                        {t.ordered} {line.quantity} {line.unitName}
                      </span>
                    )}
                  </span>
                  <span className="pick-qty">
                    {done ? state.packed : line.quantity} {line.unitName}
                  </span>
                </button>
                {done && !delivered && (
                  editing === line.id ? (
                    <div className="pack-adjust">
                      <span className="muted">{t.gave}</span>
                      <button className="btn secondary small" disabled={pending === line.id || (state.packed ?? 0) === 0} onClick={() => save(line, Math.max(0, (state.packed ?? 0) - 1))}>−</button>
                      <strong>
                        {state.packed} {line.unitName}
                      </strong>
                      <button className="btn secondary small" disabled={pending === line.id} onClick={() => save(line, (state.packed ?? 0) + 1)}>+</button>
                      <button className="link-button" onClick={() => setEditing(null)}>✓</button>
                    </div>
                  ) : (
                    <button className="link-button small-link pack-change" onClick={() => setEditing(line.id)}>{t.changeQty}</button>
                  )
                )}
              </div>
            );
          })}
        </section>
      ))}
      {delivered && (
        <form action={undoDeliverAction} className="center">
          <input type="hidden" name="orderId" value={orderId} />
          <SubmitButton className="link-button">{t.undoDeliver}</SubmitButton>
        </form>
      )}
      {(finished || delivered) && (
        <div className="bottom-action owner">
          <p className="notice center">✓ {delivered ? `${t.delivered}. ${t.deliveredHint}` : fill(t.shopDone, { shop: shopName })}</p>
          {deliverState?.error && <p className="notice error" role="alert">{deliverState.error}</p>}
          {!delivered ? (
            <form action={deliver} style={{ marginTop: 10 }}>
              <input type="hidden" name="orderId" value={orderId} />
              <button className="btn block big" disabled={delivering}>{delivering ? "…" : t.deliver}</button>
            </form>
          ) : next ? (
            <Link prefetch={false} href={`/owner/pick?date=${date}&shop=${next.shopId}`} className="btn block big" style={{ marginTop: 10 }}>
              {fill(t.nextShop, { shop: next.shopName })} →
            </Link>
          ) : (
            <Link prefetch={false} href={`/owner/pick?date=${date}`} className="btn block big" style={{ marginTop: 10 }}>
              {t.allDone}
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
