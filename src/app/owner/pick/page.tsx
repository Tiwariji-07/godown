import Link from "next/link";
import { PickChecklist } from "@/components/pick-checklist";
import { addDays, deliveryDateFor, formatDay, isDateString, toDbDate } from "@/lib/dates";
import { buildPickList } from "@/lib/picklist";
import { shopCode } from "@/lib/shops";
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
    select: { quantity: true, item: { select: { id: true, name: true, rack: true } }, unit: { select: { name: true, factor: true } }, order: { select: { shop: { select: { id: true, name: true, code: true, sortOrder: true } } } } },
  });
  const list = buildPickList(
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

  return (
    <div className="stack">
      <div className="page-head">
        <h1>
          {t.pick.title} {formatDay(date, lang)}
        </h1>
        <div className="row date-nav no-print">
          <Link prefetch={false} className="btn secondary small" href={`/owner/pick?date=${addDays(date, -1)}`} aria-label={t.today.prev}>←</Link>
          <Link prefetch={false} className="btn secondary small" href={`/owner/pick?date=${addDays(date, 1)}`} aria-label={t.today.next}>→</Link>
        </div>
      </div>
      {list.racks.length === 0 ? <p className="notice warn">{t.pick.empty}</p> : <PickChecklist key={date} date={date} list={list} t={{ ...t.pick, ...t.pickMore }} />}
    </div>
  );
}
