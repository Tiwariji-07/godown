import Link from "next/link";
import { getDb } from "@/server/db";
import { getDict } from "@/server/lang";
import { requireOwner } from "@/server/session";

export default async function ItemsPage() {
  await requireOwner();
  const { t } = await getDict();
  const items = await getDb().item.findMany({
    orderBy: [{ active: "desc" }, { category: "asc" }, { name: "asc" }],
    select: { id: true, name: true, localNames: true, category: true, rack: true, active: true, photoType: true, photoVersion: true, units: { orderBy: { factor: "asc" }, select: { name: true, factor: true } } },
  });
  // Group by category, so the list looks like the chips on the order screen. Items not in use come last.
  const groups = new Map<string, typeof items>();
  for (const item of items) {
    const name = item.active ? item.category || "—" : t.items.inactive;
    groups.set(name, [...(groups.get(name) ?? []), item]);
  }
  return (
    <div className="stack">
      <div className="page-head">
        <h1>
          {t.items.title} ({items.length})
        </h1>
        <Link prefetch={false} className="btn" href="/owner/items/new">+ {t.items.add}</Link>
      </div>
      {items.length === 0 ? (
        <p className="notice warn">{t.items.empty}</p>
      ) : (
        [...groups.entries()].map(([group, list]) => (
          <section key={group} className="card item-group">
            <h2>
              {group} <span className="muted">{list.length}</span>
            </h2>
            {list.map((item) => (
              <Link prefetch={false} key={item.id} href={`/owner/items/${item.id}`} className={`item-row${item.active ? "" : " inactive"}`}>
                {/* eslint-disable-next-line @next/next/no-img-element -- small photos from our own API. */}
                {item.photoType ? <img className="thumb" src={`/api/items/${item.id}/photo?v=${item.photoVersion}`} alt="" loading="lazy" decoding="async" /> : <span className="thumb empty">{item.name.slice(0, 2).toUpperCase()}</span>}
                <span className="item-main">
                  <strong>{item.name}</strong>
                  {item.localNames.length > 0 && <span className="muted">{item.localNames.join(", ")}</span>}
                  <span className="muted">{item.units.map((unit) => (unit.factor === 1 ? unit.name : `${unit.name} (${unit.factor} ${item.units[0].name})`)).join(" · ")}</span>
                </span>
                <span className="muted">{item.rack}</span>
              </Link>
            ))}
          </section>
        ))
      )}
    </div>
  );
}
