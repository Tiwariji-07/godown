import Link from "next/link";
import { PrintButton } from "@/components/print-button";
import { addDays, deliveryDateFor, formatDay, isDateString, toDbDate } from "@/lib/dates";
import { buildPickList } from "@/lib/picklist";
import { getDb } from "@/server/db";
import { getDict } from "@/server/lang";
import { requireOwner } from "@/server/session";

export default async function PickPage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  await requireOwner();
  const { date: asked } = await searchParams;
  const date = isDateString(asked) ? asked : deliveryDateFor();
  const { lang, t } = await getDict();
  const lines = await getDb().orderLine.findMany({
    where: { order: { forDate: toDbDate(date), shop: { active: true } } },
    select: { quantity: true, item: { select: { id: true, name: true, rack: true } }, unit: { select: { name: true, factor: true } }, order: { select: { shop: { select: { id: true, name: true, sortOrder: true } } } } },
  });
  const { racks, shops } = buildPickList(
    lines.map((line) => ({
      shopId: line.order.shop.id,
      shopName: line.order.shop.name,
      shopSort: line.order.shop.sortOrder,
      itemId: line.item.id,
      itemName: line.item.name,
      rack: line.item.rack,
      unitName: line.unit.name,
      factor: line.unit.factor,
      quantity: line.quantity,
    })),
  );

  return (
    <div className="stack">
      <div className="page-head">
        <h1>
          {t.pick.title} {formatDay(date, lang)}
        </h1>
        <div className="row no-print">
          <Link className="btn secondary small" href={`/owner/pick?date=${addDays(date, -1)}`}>←</Link>
          <Link className="btn secondary small" href={`/owner/pick?date=${addDays(date, 1)}`}>→</Link>
          <PrintButton label={t.pick.print} />
        </div>
      </div>
      {racks.length === 0 ? (
        <p className="notice warn">{t.pick.empty}</p>
      ) : (
        <>
          <section className="card">
            <h2 style={{ marginBottom: 6 }}>{t.pick.byRack}</h2>
            {racks.map((rack) => (
              <div key={rack.rack || "none"} className="pick-rack">
                <h2>{rack.rack ? `${t.pick.rack} ${rack.rack}` : t.pick.noRack}</h2>
                {rack.items.map((item) => (
                  <div key={item.itemId} className="pick-item">
                    <div className="top">
                      <span>{item.itemName}</span>
                      <span>{item.total}</span>
                    </div>
                    <div className="shops">{item.shops.map((shop) => `${shop.shopName}: ${shop.quantity}`).join("   ·   ")}</div>
                  </div>
                ))}
              </div>
            ))}
          </section>
          <h2 style={{ marginTop: 8 }}>{t.pick.byShop}</h2>
          {shops.map((shop) => (
            <section key={shop.shopId} className="card pack-shop">
              <h2 style={{ marginBottom: 6 }}>{shop.shopName}</h2>
              <table className="table">
                <tbody>
                  {shop.items.map((item) => (
                    <tr key={item.itemName}>
                      <td style={{ width: 28 }}>☐</td>
                      <td>{item.itemName}</td>
                      <td className="muted">{item.rack}</td>
                      <td style={{ textAlign: "right", fontWeight: 800 }}>{item.quantity}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          ))}
        </>
      )}
    </div>
  );
}
