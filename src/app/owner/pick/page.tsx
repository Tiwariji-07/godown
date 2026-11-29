import Link from "next/link";
import { PackOneShop, PackShopList } from "@/components/packing";
import { addDays, deliveryDateFor, formatDay, isDateString, toDbDate } from "@/lib/dates";
import { buildPickList } from "@/lib/picklist";
import { shopCode } from "@/lib/shops";
import { getDb } from "@/server/db";
import { getDict } from "@/server/lang";
import { requireOwner } from "@/server/session";

/**
 * Packing: one person fills one shop's bag at a time. Without `shop` the page lists the shops;
 * with `shop` it shows that shop's items in rack order.
 */
export default async function PackingPage({ searchParams }: { searchParams: Promise<{ date?: string; shop?: string }> }) {
  await requireOwner();
  const { date: asked, shop: shopId } = await searchParams;
  const date = isDateString(asked) ? asked : deliveryDateFor();
  const { lang, t } = await getDict();
  const db = getDb();
  const [lines, notes] = await Promise.all([
    db.orderLine.findMany({
      where: { order: { forDate: toDbDate(date), shop: { active: true } } },
      select: { quantity: true, item: { select: { id: true, name: true, rack: true } }, unit: { select: { name: true, factor: true } }, order: { select: { shop: { select: { id: true, name: true, code: true, sortOrder: true } } } } },
    }),
    db.order.findMany({ where: { forDate: toDbDate(date), note: { not: "" } }, select: { shopId: true, note: true } }),
  ]);
  const { shops } = buildPickList(
    lines.map((line) => ({
      shopId: line.order.shop.id,
      shopName: line.order.shop.name,
      shopCode: shopCode(line.order.shop.name, line.order.shop.code),
      shopSort: line.order.shop.sortOrder,
      itemId: line.item.id,
      itemName: line.item.name,
      rack: line.item.rack,
      unitName: line.unit.name,
      factor: line.unit.factor,
      quantity: line.quantity,
    })),
  );

  const shop = shops.find((each) => each.shopId === shopId);
  if (shop) {
    const note = notes.find((each) => each.shopId === shop.shopId)?.note ?? "";
    return <PackOneShop key={`${date}:${shop.shopId}`} date={date} shop={shop} shops={shops} note={note} t={t.pick} />;
  }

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
      {shops.length === 0 ? <p className="notice warn">{t.pick.empty}</p> : <PackShopList key={date} date={date} shops={shops} t={t.pick} />}
    </div>
  );
}
