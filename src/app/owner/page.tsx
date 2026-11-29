import Link from "next/link";
import { lockOrders } from "@/app/actions";
import { addDays, deliveryDateFor, formatDay, formatTime, isDateString, salesDateFor, toDbDate } from "@/lib/dates";
import { formatRupees } from "@/lib/money";
import { getDb } from "@/server/db";
import { getDict } from "@/server/lang";
import { requireOwner } from "@/server/session";

export default async function TodayPage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  await requireOwner();
  const { date: asked } = await searchParams;
  const date = isDateString(asked) ? asked : deliveryDateFor();
  const { lang, t } = await getDict();
  const db = getDb();
  const [shops, orders, closes] = await Promise.all([
    db.shop.findMany({ where: { active: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }),
    db.order.findMany({ where: { forDate: toDbDate(date) }, select: { shopId: true, sentAt: true, lockedAt: true, note: true, _count: { select: { lines: true } } } }),
    db.dailyClose.findMany({ where: { salesDate: toDbDate(salesDateFor(date)) } }),
  ]);
  const orderByShop = new Map(orders.map((order) => [order.shopId, order]));
  const cashByShop = new Map(closes.map((close) => [close.shopId, close.workerCashPaise]));
  const packing = orders.some((order) => order.lockedAt);

  return (
    <div className="stack">
      <div className="page-head">
        <h1>
          {t.today.title} {formatDay(date, lang)}
        </h1>
        <div className="row">
          <Link className="btn secondary small" href={`/owner?date=${addDays(date, -1)}`}>← {t.today.prev}</Link>
          <Link className="btn secondary small" href={`/owner?date=${addDays(date, 1)}`}>{t.today.next} →</Link>
        </div>
      </div>

      {shops.length === 0 && <p className="notice warn">{t.today.noShops}</p>}
      <div className="shop-list">
        {shops.map((shop) => {
          const order = orderByShop.get(shop.id);
          const cash = cashByShop.get(shop.id);
          return (
            <Link key={shop.id} href={`/owner/orders/${shop.id}?date=${date}`} className="card" style={{ textDecoration: "none" }}>
              <div className="row">
                <h2>{shop.name}</h2>
                {order?.lockedAt ? <span className="pill muted">{t.today.packing}</span> : order ? <span className="pill good">{t.today.sent} {formatTime(order.sentAt, lang)}</span> : <span className="pill warn">{t.today.notSent}</span>}
              </div>
              <p className="muted" style={{ margin: "8px 0 0" }}>
                {order ? `${order._count.lines} ${t.today.lines}` : "—"} · {t.today.cash} {cash == null ? "—" : formatRupees(cash)}
              </p>
              {order?.note && <p style={{ margin: "6px 0 0" }}>“{order.note}”</p>}
            </Link>
          );
        })}
      </div>

      <div className="card stack">
        <div className="row">
          <Link className="btn" href={`/owner/pick?date=${date}`}>{t.nav.pick} →</Link>
          <form action={lockOrders}>
            <input type="hidden" name="date" value={date} />
            <input type="hidden" name="locked" value={packing ? "false" : "true"} />
            <button className={packing ? "btn secondary" : "btn secondary"} disabled={orders.length === 0}>{packing ? t.today.reopen : t.today.startPacking}</button>
          </form>
        </div>
        <p className="muted" style={{ margin: 0 }}>{t.today.lockHint}</p>
      </div>
    </div>
  );
}
