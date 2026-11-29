import Link from "next/link";
import { ItemsBrowser, type BrowserItem } from "@/components/items-browser";
import { formatMoney } from "@/lib/money";
import { formatBase } from "@/lib/units";
import { getDb } from "@/server/db";
import { getDict } from "@/server/lang";
import { requireOwner } from "@/server/session";
import { stockLevels } from "@/server/stock";
import { fill } from "@/lib/i18n";

export default async function ItemsPage({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  await requireOwner();
  const { saved } = await searchParams;
  const { t } = await getDict();
  const [items, stock] = await Promise.all([
    getDb().item.findMany({
      orderBy: [{ active: "desc" }, { category: "asc" }, { name: "asc" }],
      select: { id: true, name: true, localNames: true, category: true, rack: true, active: true, costPaise: true, reorderBase: true, photoType: true, photoVersion: true, units: { orderBy: { factor: "asc" }, select: { name: true, factor: true } } },
    }),
    stockLevels(),
  ]);
  const rows: BrowserItem[] = items.map((item) => {
    const base = stock.get(item.id) ?? 0;
    const biggest = item.units[item.units.length - 1];
    return {
      id: item.id,
      name: item.name,
      localNames: item.localNames,
      group: item.active ? item.category || "—" : t.items.inactive,
      rack: item.rack,
      active: item.active,
      photoUrl: item.photoType ? `/api/items/${item.id}/photo?v=${item.photoVersion}` : null,
      stockText: formatBase(base, item.units),
      stockNegative: base < 0,
      low: item.active && item.reorderBase !== null && base < item.reorderBase,
      costText: item.costPaise != null && biggest ? `${formatMoney(item.costPaise * biggest.factor)} / ${biggest.name}` : null,
    };
  });

  return (
    <div className="stack">
      <div className="page-head">
        <h1>
          {t.items.title} ({items.length})
        </h1>
        <Link prefetch={false} className="btn" href="/owner/items/purchase">+ {t.stock.purchase}</Link>
      </div>
      <div className="row action-row">
        <Link prefetch={false} className="btn secondary small" href="/owner/items/count">{t.stock.count}</Link>
        <Link prefetch={false} className="btn secondary small" href="/owner/items/purchases">{t.stock.purchases}</Link>
        <Link prefetch={false} className="btn secondary small" href="/owner/items/new">+ {t.items.add}</Link>
        <Link prefetch={false} className="btn secondary small" href="/owner/buyers">{t.stock.sell}</Link>
      </div>
      {saved === "purchase" && <p className="notice">{t.stock.savedPurchase}</p>}
      {rows.some((row) => row.low) && <p className="notice warn">{fill(t.stock.lowCount, { n: rows.filter((row) => row.low).length })}</p>}
      {saved === "count" && <p className="notice">{t.stock.savedCount}</p>}
      {items.length === 0 ? <p className="notice warn">{t.items.empty}</p> : <ItemsBrowser items={rows} t={t.stock} />}
    </div>
  );
}
