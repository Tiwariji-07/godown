import Link from "next/link";
import { lockOrders, startPacking } from "@/app/actions";
import { addDays, deliveryDateFor, formatDay, formatTime, isDateString, salesDateFor, toDbDate } from "@/lib/dates";
import { fill } from "@/lib/i18n";
import { formatRupees } from "@/lib/money";
import { SubmitButton } from "@/components/submit-button";
import { getDb } from "@/server/db";
import { getDict } from "@/server/lang";
import { requireOwner } from "@/server/session";
import { lowStockItems } from "@/server/stock";

export default async function TodayPage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  await requireOwner();
  const { date: asked } = await searchParams;
  const date = isDateString(asked) ? asked : deliveryDateFor();
  const { lang, t } = await getDict();
  const db = getDb();
  const [shops, orders, closes, low] = await Promise.all([
    db.shop.findMany({
      where: { active: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: { id: true, name: true, users: { where: { role: "WORKER", active: true }, select: { phone: true }, take: 1 } },
    }),
    db.order.findMany({ where: { forDate: toDbDate(date) }, select: { shopId: true, sentAt: true, lockedAt: true, note: true, _count: { select: { lines: true } } } }),
    db.dailyClose.findMany({ where: { salesDate: toDbDate(salesDateFor(date)) } }),
    lowStockItems(),
  ]);
  const orderByShop = new Map(orders.map((order) => [order.shopId, order]));
  const cashByShop = new Map(closes.map((close) => [close.shopId, close.workerCashPaise]));
  const packing = orders.some((order) => order.lockedAt);
  const sentCount = shops.filter((shop) => orderByShop.has(shop.id)).length;
  const cashTotal = shops.reduce((sum, shop) => sum + (cashByShop.get(shop.id) ?? 0), 0);

  // Shops that did not send come first, so a missing order cannot hide in the middle of the list.
  const sorted = [...shops].sort((a, b) => {
    const orderA = orderByShop.get(a.id);
    const orderB = orderByShop.get(b.id);
    if (!orderA !== !orderB) return orderA ? 1 : -1;
    return (orderA?.sentAt.getTime() ?? 0) - (orderB?.sentAt.getTime() ?? 0);
  });

  return (
    <div className="stack today">
      <div className="page-head">
        <h1>
          {t.today.title} {formatDay(date, lang)}
        </h1>
        <div className="row date-nav">
          <Link prefetch={false} className="btn secondary small" href={`/owner?date=${addDays(date, -1)}`} aria-label={t.today.prev}>←</Link>
          <Link prefetch={false} className="btn secondary small" href={`/owner?date=${addDays(date, 1)}`} aria-label={t.today.next}>→</Link>
        </div>
      </div>

      {shops.length === 0 ? (
        <p className="notice warn">{t.today.noShops}</p>
      ) : (
        <div className="card dark progress-card">
          <div className="row">
            <strong>{fill(t.today.progress, { sent: sentCount, total: shops.length })}</strong>
            <span>
              {t.today.cash} {formatRupees(cashTotal)}
            </span>
          </div>
          <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={shops.length} aria-valuenow={sentCount}>
            <div style={{ width: `${(sentCount / shops.length) * 100}%` }} />
          </div>
        </div>
      )}

      {low.length > 0 && (
        <Link prefetch={false} href="/owner/items" className="notice warn">
          {fill(t.stock.lowCount, { n: low.length })} →
        </Link>
      )}

      <div className="shop-list">
        {sorted.map((shop) => {
          const order = orderByShop.get(shop.id);
          const cash = cashByShop.get(shop.id);
          const phone = shop.users[0]?.phone;
          if (!order) {
            return (
              <div key={shop.id} className="card shop-card missing">
                <div className="row">
                  <span className="shop-name">{shop.name}</span>
                  {phone ? <a className="btn danger-solid small" href={`tel:+91${phone}`}>{t.today.call}</a> : <span className="muted">{t.today.noWorker}</span>}
                </div>
                <div className="row">
                  <span className="pill bad">{t.today.notSent}</span>
                  <Link prefetch={false} href={`/owner/orders/${shop.id}?date=${date}`} className="open-link">{t.today.enterOrder} ›</Link>
                </div>
              </div>
            );
          }
          return (
            <Link prefetch={false} key={shop.id} href={`/owner/orders/${shop.id}?date=${date}`} className="card shop-card">
              <div className="row">
                <span className="shop-name">{shop.name}</span>
                <strong className="money">
                  {cash == null ? "—" : formatRupees(cash)} <span className="chevron" aria-hidden="true">›</span>
                </strong>
              </div>
              <div className="row muted">
                <span>
                  {t.today.sent} {formatTime(order.sentAt, lang)} · {order._count.lines} {order._count.lines === 1 ? t.order.item : t.order.items}
                </span>
                {order.lockedAt && <span className="pill muted">{t.today.packing}</span>}
              </div>
              {order.note && <p className="shop-note">“{order.note}”</p>}
            </Link>
          );
        })}
      </div>

      {orders.length > 0 && (
        <div className="bottom-action owner">
          {packing ? (
            <div className="stack" style={{ gap: 8 }}>
              <Link prefetch={false} className="btn block big" href={`/owner/pick?date=${date}`}>{t.today.openPick} →</Link>
              <form action={lockOrders}>
                <input type="hidden" name="date" value={date} />
                <input type="hidden" name="locked" value="false" />
                <SubmitButton className="link-button block">{t.today.reopen}</SubmitButton>
              </form>
            </div>
          ) : (
            <form action={startPacking}>
              <input type="hidden" name="date" value={date} />
              <SubmitButton className="btn block big">{t.today.startAndPick}</SubmitButton>
              <p className="muted center">{t.today.lockHint}</p>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
