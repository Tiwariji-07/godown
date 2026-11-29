import Link from "next/link";
import { getDb } from "@/server/db";
import { getDict } from "@/server/lang";
import { requireOwner } from "@/server/session";

export default async function ItemsPage() {
  await requireOwner();
  const { t } = await getDict();
  const items = await getDb().item.findMany({
    orderBy: [{ active: "desc" }, { rack: "asc" }, { name: "asc" }],
    select: { id: true, name: true, localNames: true, rack: true, active: true, photoType: true, photoVersion: true, units: { orderBy: { factor: "asc" }, select: { name: true, factor: true } } },
  });
  return (
    <div className="stack">
      <div className="page-head">
        <h1>{t.items.title} ({items.length})</h1>
        <Link className="btn" href="/owner/items/new">+ {t.items.add}</Link>
      </div>
      {items.length === 0 ? (
        <p className="notice warn">{t.items.empty}</p>
      ) : (
        <div className="card">
          <table className="table">
            <tbody>
              {items.map((item) => (
                <tr key={item.id} style={item.active ? undefined : { opacity: 0.5 }}>
                  <td style={{ width: 52 }}>
                    {/* eslint-disable-next-line @next/next/no-img-element -- small photos from our own API. */}
                    {item.photoType ? <img className="thumb" src={`/api/items/${item.id}/photo?v=${item.photoVersion}`} alt="" /> : <span className="thumb empty" />}
                  </td>
                  <td>
                    <Link href={`/owner/items/${item.id}`}>
                      <strong>{item.name}</strong>
                    </Link>
                    {item.localNames.length > 0 && <div className="muted">{item.localNames.join(", ")}</div>}
                    <div className="muted">{item.units.map((unit) => (unit.factor === 1 ? unit.name : `${unit.name} (${unit.factor} ${item.units[0].name})`)).join(" · ")}</div>
                  </td>
                  <td className="muted" style={{ textAlign: "right" }}>
                    {item.rack}
                    {!item.active && <div>{t.items.inactive}</div>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
