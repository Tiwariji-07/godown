"use client";

import Link from "next/link";
import { useState } from "react";
import type { Dict } from "@/lib/i18n";
import { matchScore } from "@/lib/search";

export type BrowserItem = {
  id: string;
  name: string;
  localNames: string[];
  group: string;
  rack: string;
  active: boolean;
  photoUrl: string | null;
  stockText: string;
  stockNegative: boolean;
  costText: string | null;
  low: boolean;
};

/** The item list with stock, grouped by category, with a search that forgives short forms and Hindi names. */
export function ItemsBrowser({ items, t }: { items: BrowserItem[]; t: Dict["stock"] }) {
  const [search, setSearch] = useState("");
  const [onlyLow, setOnlyLow] = useState(false);
  const query = search.trim();
  const base = onlyLow ? items.filter((item) => item.low) : items;
  const shown = query
    ? items
        .map((item) => ({ item, score: matchScore(query, [item.name, ...item.localNames]) }))
        .filter((entry) => entry.score > 0)
        .sort((a, b) => b.score - a.score)
        .map((entry) => entry.item)
    : base;

  // While searching, one flat list ranked by match; otherwise groups by category.
  const groups = new Map<string, BrowserItem[]>();
  for (const item of shown) {
    const name = query ? "" : item.group;
    groups.set(name, [...(groups.get(name) ?? []), item]);
  }

  return (
    <div className="stack">
      <div className="order-tools">
        <input type="search" placeholder={t.search} aria-label={t.search} value={search} onChange={(event) => setSearch(event.target.value)} />
        {items.some((item) => item.low) && (
          <div className="chips">
            <button type="button" className="chip" aria-pressed={!onlyLow} onClick={() => setOnlyLow(false)}>
              {items.length}
            </button>
            <button type="button" className="chip" aria-pressed={onlyLow} onClick={() => setOnlyLow(true)}>
              {t.low} <b>{items.filter((item) => item.low).length}</b>
            </button>
          </div>
        )}
      </div>
      {shown.length === 0 && <p className="muted center">{t.noMatch}</p>}
      {[...groups.entries()].map(([group, list]) => (
        <section key={group || "results"} className="card item-group">
          {group && (
            <h2>
              {group} <span className="muted">{list.length}</span>
            </h2>
          )}
          {list.map((item) => (
            <Link prefetch={false} key={item.id} href={`/owner/items/${item.id}`} className={`item-row${item.active ? "" : " inactive"}`}>
              {/* eslint-disable-next-line @next/next/no-img-element -- small photos from our own API. */}
              {item.photoUrl ? <img className="thumb" src={item.photoUrl} alt="" loading="lazy" decoding="async" /> : <span className="thumb empty">{item.name.slice(0, 2).toUpperCase()}</span>}
              <span className="item-main">
                <strong>{item.name}</strong>
                {item.localNames.length > 0 && <span className="muted">{item.localNames.join(", ")}</span>}
                <span className="muted">
                  {item.rack && `${item.rack} · `}
                  {item.costText ? `${t.cost} ${item.costText}` : ""}
                </span>
              </span>
              <span className={`stock-qty${item.stockNegative || item.low ? " negative" : ""}`}>
                {item.stockText}
                {item.low && <small className="low-mark">{t.low}</small>}
              </span>
            </Link>
          ))}
        </section>
      ))}
    </div>
  );
}
