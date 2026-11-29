"use client";

import { useEffect, useState } from "react";
import { fill, type Dict } from "@/lib/i18n";
import type { PackShop, PickRack } from "@/lib/picklist";

type Texts = Dict["pick"] & Dict["pickMore"];
type View = "rack" | "shop";

function useTicks(storageKey: string) {
  const [ticks, setTicks] = useState<Set<string>>(() => {
    try {
      return new Set(JSON.parse(localStorage.getItem(storageKey) ?? "[]") as string[]);
    } catch {
      return new Set();
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify([...ticks]));
    } catch {
      // Without storage the ticks last until the page closes.
    }
  }, [storageKey, ticks]);
  const toggle = (id: string) =>
    setTicks((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  return { ticks, toggle, clear: () => setTicks(new Set()) };
}

function Progress({ done, total, label }: { done: number; total: number; label: string }) {
  return (
    <div className="pick-progress">
      <div className="row">
        <strong>{label}</strong>
        <span className="muted">{total ? Math.round((done / total) * 100) : 0}%</span>
      </div>
      <div className="progress light" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done}>
        <div style={{ width: `${total ? (done / total) * 100 : 0}%` }} />
      </div>
    </div>
  );
}

/**
 * A checklist for the morning. "By rack" is one walk through the godown for all shops.
 * "By shop" is the packing of each shop's bag. Ticks stay on this phone for this date.
 */
export function PickChecklist({ date, list, t }: { date: string; list: { racks: PickRack[]; shops: PackShop[] }; t: Texts }) {
  const [view, setView] = useState<View>("rack");
  const picked = useTicks(`godown:pick:${date}`);
  const packed = useTicks(`godown:pack:${date}`);

  const pickTotal = list.racks.reduce((sum, rack) => sum + rack.items.length, 0);
  const pickDone = list.racks.reduce((sum, rack) => sum + rack.items.filter((item) => picked.ticks.has(item.itemId)).length, 0);
  const packTotal = list.shops.reduce((sum, shop) => sum + shop.items.length, 0);
  const packDone = list.shops.reduce((sum, shop) => sum + shop.items.filter((item) => packed.ticks.has(`${shop.shopId}:${item.itemId}`)).length, 0);

  return (
    <div className="stack">
      <div className="seg-control no-print" role="tablist">
        <button role="tab" aria-selected={view === "rack"} onClick={() => setView("rack")}>{t.byRack}</button>
        <button role="tab" aria-selected={view === "shop"} onClick={() => setView("shop")}>{t.byShop}</button>
      </div>

      {view === "rack" ? (
        <>
          <Progress done={pickDone} total={pickTotal} label={fill(t.picked, { done: pickDone, total: pickTotal })} />
          {pickDone === pickTotal && pickTotal > 0 && (
            <button className="notice good-notice" onClick={() => setView("shop")}>{t.allPicked} →</button>
          )}
          {list.racks.map((rack) => (
            <section key={rack.rack || "none"} className="pick-rack">
              <h2>{rack.rack ? `${t.rack} ${rack.rack}` : t.noRack}</h2>
              {rack.items.map((item) => {
                const done = picked.ticks.has(item.itemId);
                return (
                  <button key={item.itemId} className={`pick-row${done ? " done" : ""}`} aria-pressed={done} onClick={() => picked.toggle(item.itemId)}>
                    <span className="tick" aria-hidden="true">{done ? "✓" : ""}</span>
                    <span className="pick-main">
                      <span className="pick-name">{item.itemName}</span>
                      <span className="pick-shops">{item.shops.map((shop) => `${shop.shopCode} ${shop.quantity}`).join("  ·  ")}</span>
                    </span>
                    <span className="pick-qty">{item.total}</span>
                  </button>
                );
              })}
            </section>
          ))}
          <button className="link-button no-print" onClick={picked.clear}>{t.clearTicks}</button>
        </>
      ) : (
        <>
          <Progress done={packDone} total={packTotal} label={fill(t.packed, { done: packDone, total: packTotal })} />
          {packDone === packTotal && packTotal > 0 && <p className="notice">{t.allPacked}</p>}
          {list.shops.map((shop) => {
            const shopDone = shop.items.every((item) => packed.ticks.has(`${shop.shopId}:${item.itemId}`));
            return (
              <section key={shop.shopId} className="pick-rack pack-shop">
                <h2>
                  {shop.shopName} {shopDone && <span className="pill good">✓</span>}
                </h2>
                {shop.items.map((item) => {
                  const id = `${shop.shopId}:${item.itemId}`;
                  const done = packed.ticks.has(id);
                  return (
                    <button key={id} className={`pick-row${done ? " done" : ""}`} aria-pressed={done} onClick={() => packed.toggle(id)}>
                      <span className="tick" aria-hidden="true">{done ? "✓" : ""}</span>
                      <span className="pick-main">
                        <span className="pick-name">{item.itemName}</span>
                        <span className="pick-shops">{item.rack ? `${t.rack} ${item.rack}` : t.noRack}</span>
                      </span>
                      <span className="pick-qty">{item.quantity}</span>
                    </button>
                  );
                })}
              </section>
            );
          })}
          <button className="link-button no-print" onClick={packed.clear}>{t.clearTicks}</button>
        </>
      )}
    </div>
  );
}
