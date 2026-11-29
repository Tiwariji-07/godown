"use client";

import Link from "next/link";
import { useMemo } from "react";
import { deliverAction, undoDeliverAction } from "@/app/actions";
import { fill, type Dict } from "@/lib/i18n";
import { useStoredJson } from "@/lib/local-store";
import type { PackShop } from "@/lib/picklist";
import { SubmitButton } from "./submit-button";

type Texts = Dict["pick"];

/** Ticks for one delivery date, kept on this phone. Each tap writes them at once. */
function usePacked(date: string) {
  const [saved, save] = useStoredJson<string[]>(`godown:pack:${date}`);
  const ticks = useMemo(() => new Set(saved ?? []), [saved]);
  const toggle = (id: string) => {
    const next = new Set(ticks);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    save([...next]);
  };
  const clearShop = (shopId: string) => save([...ticks].filter((id) => !id.startsWith(`${shopId}:`)));
  return { ticks, toggle, clearShop };
}

const tickId = (shopId: string, itemId: string) => `${shopId}:${itemId}`;
const packedCount = (shop: PackShop, ticks: Set<string>) => shop.items.filter((item) => ticks.has(tickId(shop.shopId, item.itemId))).length;
const shopHref = (date: string, shopId: string) => `/owner/pick?date=${date}&shop=${shopId}`;

function Progress({ done, total, label }: { done: number; total: number; label: string }) {
  return (
    <div className="pick-progress">
      <strong>{label}</strong>
      <div className="progress light" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done}>
        <div style={{ width: `${total ? (done / total) * 100 : 0}%` }} />
      </div>
    </div>
  );
}

/** All shops of the day. One person packs one shop's bag at a time, so this is the list to choose from. */
export function PackShopList({ date, shops, delivered, t }: { date: string; shops: PackShop[]; delivered: Record<string, boolean>; t: Texts }) {
  const { ticks } = usePacked(date);
  const done = shops.filter((shop) => packedCount(shop, ticks) === shop.items.length).length;
  return (
    <div className="stack">
      <Progress done={done} total={shops.length} label={fill(t.shopsPacked, { done, total: shops.length })} />
      {done === shops.length && <p className="notice">{t.allDone}</p>}
      <div className="shop-list">
        {shops.map((shop) => {
          const count = packedCount(shop, ticks);
          const finished = count === shop.items.length;
          return (
            <Link prefetch={false} key={shop.shopId} href={shopHref(date, shop.shopId)} className={`card shop-card${finished ? " packed" : ""}`}>
              <div className="row">
                <span className="shop-name">{shop.shopName}</span>
                <span className="chevron" aria-hidden="true">›</span>
              </div>
              <div className="row">
                <span className="muted">
                  {shop.items.length} {t.items}
                </span>
                {delivered[shop.shopId] ? (
                  <span className="pill good">✓ {t.delivered}</span>
                ) : finished ? (
                  <span className="pill good">✓ {t.packed}</span>
                ) : count > 0 ? (
                  <span className="pill warn">{fill(t.inProgress, { done: count, total: shop.items.length })}</span>
                ) : (
                  <span className="pill muted">{t.notStarted}</span>
                )}
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}

/** One shop's bag: its items in rack order, so one walk through the godown fills the bag. */
export function PackOneShop({ date, shop, shops, note, order, delivered, t }: { date: string; shop: PackShop; shops: PackShop[]; note: string; order: { id: string; delivered: boolean }; delivered: Record<string, boolean>; t: Texts }) {
  const { ticks, toggle, clearShop } = usePacked(date);
  const count = packedCount(shop, ticks);
  const finished = count === shop.items.length;

  // The next shop in the usual order that still has items to pack.
  const index = shops.findIndex((each) => each.shopId === shop.shopId);
  const next = [...shops.slice(index + 1), ...shops.slice(0, index)].find((each) => !delivered[each.shopId] && packedCount(each, ticks) < each.items.length);

  // Group the items under their rack. The list is already sorted by rack.
  const racks: { rack: string; items: PackShop["items"] }[] = [];
  for (const item of shop.items) {
    const last = racks[racks.length - 1];
    if (last && last.rack === item.rack) last.items.push(item);
    else racks.push({ rack: item.rack, items: [item] });
  }

  return (
    <div className="stack">
      <div className="row">
        <Link prefetch={false} href={`/owner/pick?date=${date}`} className="btn secondary small">← {t.allShops}</Link>
      </div>
      <h1>{shop.shopName}</h1>
      {note && <p className="notice warn">“{note}”</p>}
      <Progress done={count} total={shop.items.length} label={fill(t.itemsPacked, { done: count, total: shop.items.length })} />
      {racks.map((group) => (
        <section key={group.rack || "none"} className="pick-rack">
          <h2>{group.rack ? `${t.rack} ${group.rack}` : t.noRack}</h2>
          {group.items.map((item) => {
            const done = ticks.has(tickId(shop.shopId, item.itemId));
            return (
              <button key={item.itemId} className={`pick-row${done ? " done" : ""}`} aria-pressed={done} onClick={() => toggle(tickId(shop.shopId, item.itemId))}>
                <span className="tick" aria-hidden="true">{done ? "✓" : ""}</span>
                <span className="pick-main">
                  <span className="pick-name">{item.itemName}</span>
                </span>
                <span className="pick-qty">{item.quantity}</span>
              </button>
            );
          })}
        </section>
      ))}
      {count > 0 && (
        <button className="link-button" onClick={() => clearShop(shop.shopId)}>{t.clearTicks}</button>
      )}
      {order.delivered && (
        <form action={undoDeliverAction} className="center">
          <input type="hidden" name="orderId" value={order.id} />
          <SubmitButton className="link-button">{t.undoDeliver}</SubmitButton>
        </form>
      )}
      {(finished || order.delivered) && (
        <div className="bottom-action owner">
          <p className="notice center">✓ {order.delivered ? `${t.delivered}. ${t.deliveredHint}` : fill(t.shopDone, { shop: shop.shopName })}</p>
          {!order.delivered ? (
            // Packed but still in the godown: the next step is to hand it over.
            <form action={deliverAction} style={{ marginTop: 10 }}>
              <input type="hidden" name="orderId" value={order.id} />
              <SubmitButton className="btn block big">{t.deliver}</SubmitButton>
            </form>
          ) : next ? (
            <Link prefetch={false} href={shopHref(date, next.shopId)} className="btn block big" style={{ marginTop: 10 }}>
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
