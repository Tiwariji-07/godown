import Link from "next/link";
import { PackOneShop, type PackLine } from "@/components/packing";
import { addDays, deliveryDateFor, formatDay, isDateString, toDbDate } from "@/lib/dates";
import { fill } from "@/lib/i18n";
import { getDb } from "@/server/db";
import { getDict } from "@/server/lang";
import { requireOwner } from "@/server/session";

const byText = (a: string, b: string) => a.localeCompare(b, "en", { numeric: true, sensitivity: "base" });

/**
 * Packing: one person fills one shop's bag at a time. Ticks are in the database, so every phone
 * sees the same packing. Without `shop` the page lists the shops; with `shop` it shows that bag.
 */
export default async function PackingPage({ searchParams }: { searchParams: Promise<{ date?: string; shop?: string }> }) {
  await requireOwner();
  const { date: asked, shop: shopId } = await searchParams;
  const date = isDateString(asked) ? asked : deliveryDateFor();
  const { lang, t } = await getDict();
  const orders = await getDb().order.findMany({
    where: { forDate: toDbDate(date), shop: { active: true }, lines: { some: {} } },
    orderBy: [{ shop: { sortOrder: "asc" } }, { shop: { name: "asc" } }],
    select: {
      id: true,
      note: true,
      deliveredAt: true,
      shop: { select: { id: true, name: true } },
      lines: { select: { id: true, quantity: true, packedQuantity: true, packedVersion: true, unit: { select: { name: true } }, item: { select: { name: true, rack: true } } } },
    },
  });
  const shops = orders.map((order) => ({
    orderId: order.id,
    shopId: order.shop.id,
    shopName: order.shop.name,
    note: order.note,
    delivered: Boolean(order.deliveredAt),
    lines: order.lines
      .map((line): PackLine => ({ id: line.id, itemName: line.item.name, rack: line.item.rack, unitName: line.unit.name, quantity: line.quantity, packed: line.packedQuantity, version: line.packedVersion }))
      // Rack order, so one walk through the godown fills the bag. Lines with no rack come last.
      .sort((a, b) => (a.rack === "" ? 1 : 0) - (b.rack === "" ? 1 : 0) || byText(a.rack, b.rack) || byText(a.itemName, b.itemName)),
  }));

  const shop = shops.find((each) => each.shopId === shopId);
  if (shop) {
    const index = shops.indexOf(shop);
    const next = [...shops.slice(index + 1), ...shops.slice(0, index)].find((each) => !each.delivered);
    const key = `${shop.orderId}:${shop.delivered}`;
    return <PackOneShop key={key} date={date} orderId={shop.orderId} shopName={shop.shopName} note={shop.note} delivered={shop.delivered} lines={shop.lines} next={next ? { shopId: next.shopId, shopName: next.shopName } : null} t={t.pick} />;
  }

  const done = shops.filter((each) => each.delivered).length;
  return (
    <div className="stack">
      <div className="page-head">
        <h1>
          {t.pick.title} {formatDay(date, lang)}
        </h1>
        <div className="row date-nav">
          <Link prefetch={false} className="btn secondary small" href={`/owner/pick?date=${addDays(date, -1)}`} aria-label={t.today.prev}>←</Link>
          <Link prefetch={false} className="btn secondary small" href={`/owner/pick?date=${addDays(date, 1)}`} aria-label={t.today.next}>→</Link>
        </div>
      </div>
      {shops.length === 0 ? (
        <p className="notice warn">{t.pick.empty}</p>
      ) : (
        <>
          <div className="pick-progress">
            <strong>{fill(t.pick.shopsPacked, { done, total: shops.length })}</strong>
            <div className="progress light" role="progressbar" aria-valuemin={0} aria-valuemax={shops.length} aria-valuenow={done}>
              <div style={{ width: `${(done / shops.length) * 100}%` }} />
            </div>
          </div>
          <div className="shop-list">
            {shops.map((each) => {
              const packed = each.lines.filter((line) => line.packed !== null).length;
              return (
                <Link prefetch={false} key={each.shopId} href={`/owner/pick?date=${date}&shop=${each.shopId}`} className={`card shop-card${each.delivered ? " packed" : ""}`}>
                  <div className="row">
                    <span className="shop-name">{each.shopName}</span>
                    <span className="chevron" aria-hidden="true">›</span>
                  </div>
                  <div className="row">
                    <span className="muted">
                      {each.lines.length} {t.pick.items}
                    </span>
                    {each.delivered ? (
                      <span className="pill good">✓ {t.pick.delivered}</span>
                    ) : packed === each.lines.length ? (
                      <span className="pill good">✓ {t.pick.packed}</span>
                    ) : packed > 0 ? (
                      <span className="pill warn">{fill(t.pick.inProgress, { done: packed, total: each.lines.length })}</span>
                    ) : (
                      <span className="pill muted">{t.pick.notStarted}</span>
                    )}
                  </div>
                </Link>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
