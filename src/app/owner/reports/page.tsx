import Link from "@/components/nav-link";
import { addDays, formatDay, isDateString, istToday } from "@/lib/dates";
import { fill } from "@/lib/i18n";
import { formatMoney } from "@/lib/money";
import { getDict } from "@/server/lang";
import { buildReport } from "@/server/reports";
import { requireOwner } from "@/server/session";

const SHOP_COLORS = ["oklch(52% 0.12 150)", "oklch(62% 0.13 75)", "oklch(55% 0.13 250)", "oklch(58% 0.15 25)", "oklch(50% 0.1 310)", "oklch(60% 0.1 200)"];

/** Monday of the week of `date`. */
function weekStart(date: string) {
  const day = new Date(`${date}T00:00:00Z`).getUTCDay();
  return addDays(date, -((day + 6) % 7));
}

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string; period?: string }> }) {
  await requireOwner();
  const params = await searchParams;
  const { lang, t } = await getDict();
  const r = t.reports;
  const today = istToday();
  const periods = [
    { id: "week", label: r.week, from: weekStart(today), to: today },
    { id: "month", label: r.month, from: `${today.slice(0, 8)}01`, to: today },
    { id: "last30", label: r.last30, from: addDays(today, -29), to: today },
  ];
  const chosen = periods.find((period) => period.id === params.period);
  const from = chosen?.from ?? (isDateString(params.from) ? params.from : periods[0].from);
  const to = chosen?.to ?? (isDateString(params.to) && params.to >= from ? params.to : today);
  const report = await buildReport(from, to);
  const maxDay = Math.max(1, ...report.daily.map((day) => day.shops.reduce((sum, value) => sum + value, 0)));
  const chartWidth = Math.max(report.daily.length * 18, 300);

  return (
    <div className="stack">
      <div className="row">
        <Link href="/owner/money" className="btn secondary small">← {t.back}</Link>
      </div>
      <h1>{r.title}</h1>
      <nav className="tab-row">
        {periods.map((period) => (
          <Link key={period.id} href={`/owner/reports?period=${period.id}`} aria-current={from === period.from && to === period.to ? "page" : undefined}>
            {period.label}
          </Link>
        ))}
      </nav>
      <form className="row date-range" action="/owner/reports">
        <label className="field">
          <span>{r.from}</span>
          <input type="date" name="from" defaultValue={from} />
        </label>
        <label className="field">
          <span>{r.to}</span>
          <input type="date" name="to" defaultValue={to} />
        </label>
        <button className="btn secondary small">{r.show}</button>
      </form>

      <div className="card dark balance-card">
        <span>{r.total}</span>
        <strong className="big-number">{formatMoney(report.totalProfitPaise)}</strong>
        <span className="muted-light">
          {formatDay(from, lang)} – {formatDay(to, lang)}
        </span>
      </div>
      <p className="muted">{r.estimateHint}</p>

      <section className="card list-card">
        <h2>{r.estimate}</h2>
        {report.shops.map((shop) => (
          <details key={shop.shopId} className="report-shop">
            <summary className="list-row">
              <div className="list-main">
                <strong>{shop.name}</strong>
                <span className="muted">
                  {r.sales} {formatMoney(shop.salesPaise)}
                </span>
              </div>
              <strong className={shop.profitPaise < 0 ? "due-old" : "money-in"}>{formatMoney(shop.profitPaise)}</strong>
            </summary>
            <div className="report-lines">
              <div className="row">
                <span>{r.sales}</span>
                <strong>{formatMoney(shop.salesPaise)}</strong>
              </div>
              <div className="row muted">
                <span>{fill(r.cashUpi, { cash: formatMoney(shop.cashPaise), upi: formatMoney(shop.upiPaise) })}</span>
              </div>
              {(shop.creditGivenPaise !== 0 || shop.repaymentsPaise !== 0) && (
                <div className="row muted">
                  <span>{fill(r.creditLine, { credit: formatMoney(shop.creditGivenPaise), repaid: formatMoney(shop.repaymentsPaise) })}</span>
                </div>
              )}
              <div className="row">
                <span>− {r.goods}</span>
                <strong>{formatMoney(shop.goodsPaise)}</strong>
              </div>
              {shop.billsPaise > 0 && (
                <div className="row">
                  <span>− {r.bills}</span>
                  <strong>{formatMoney(shop.billsPaise)}</strong>
                </div>
              )}
              <div className="row">
                <span>− {r.expenses}</span>
                <strong>{formatMoney(shop.expensesPaise)}</strong>
              </div>
              <div className="row">
                <strong>= {r.profit}</strong>
                <strong>{formatMoney(shop.profitPaise)}</strong>
              </div>
              <span className="muted">{fill(r.orders, { sent: shop.ordersSent, late: shop.ordersLate })}</span>
              {shop.daysNotClosed > 0 && <span className="notice warn">{fill(r.notClosed, { n: shop.daysNotClosed })}</span>}
              {shop.unknownCostLines > 0 && <span className="notice warn">{fill(r.unknownCost, { n: shop.unknownCostLines })}</span>}
            </div>
          </details>
        ))}
        <div className="list-row">
          <span>{r.outsideProfit}</span>
          <strong>{formatMoney(report.outsideProfitPaise)}</strong>
        </div>
        {report.outsideUnknownCostLines > 0 && <span className="notice warn">{fill(r.outsideUnknownCost, { n: report.outsideUnknownCostLines })}</span>}
        {report.outsideSalesPaise > 0 && (
          <div className="row muted">
            <span>
              {r.outside} {formatMoney(report.outsideSalesPaise)} − {formatMoney(report.outsideCostPaise)}
            </span>
          </div>
        )}
        <div className="list-row">
          <span>+ {r.otherIncome}</span>
          <strong>{formatMoney(report.otherIncomePaise)}</strong>
        </div>
        <div className="list-row">
          <span>− {r.common}</span>
          <strong>{formatMoney(report.commonExpensesPaise)}</strong>
        </div>
        <div className="list-row">
          <strong>= {r.total}</strong>
          <strong>{formatMoney(report.totalProfitPaise)}</strong>
        </div>
      </section>

      <section className="card list-card">
        <h2>{r.cashCheck}</h2>
        <p className="muted">{r.cashCheckHint}</p>
        {report.cashCheck.length === 0 && <p className="muted">{r.cashCheckEmpty}</p>}
        {report.cashCheck.map((shop) => (
          <details key={shop.shopId} className="report-shop">
            <summary className="list-row">
              <div className="list-main">
                <strong>{shop.name}</strong>
                <span className="muted">{fill(r.cashDays, { n: shop.daysCompared, d: shop.days.length })}</span>
              </div>
              <div className="list-end">
                {shop.shortPaise > 0 && <strong className="due-old">{fill(r.cashShort, { amount: formatMoney(shop.shortPaise) })}</strong>}
                {shop.overPaise > 0 && <span className="muted">{fill(r.cashOver, { amount: formatMoney(shop.overPaise) })}</span>}
                {shop.days.length === 0 && <strong className="money-in">{r.cashMatch}</strong>}
              </div>
            </summary>
            <div className="report-lines">
              {shop.days.map((day) => (
                <div key={day.day} className="row">
                  <span>
                    {formatDay(day.day, lang)}
                    <span className="muted"> · {fill(r.cashRow, { worker: formatMoney(day.workerPaise), owner: formatMoney(day.ownerPaise) })}</span>
                  </span>
                  <strong className={day.differencePaise < 0 ? "due-old" : ""}>
                    {day.differencePaise > 0 ? "+" : ""}
                    {formatMoney(day.differencePaise)}
                  </strong>
                </div>
              ))}
            </div>
          </details>
        ))}
      </section>

      <section className="card stack">
        <h2>{r.daily}</h2>
        <div className="chart-scroll">
          <svg width={chartWidth} height={170} role="img" aria-label={r.daily}>
            {report.daily.map((day, index) => {
              let y = 150;
              return (
                <g key={day.day}>
                  {day.shops.map((value, shopIndex) => {
                    const height = (value / maxDay) * 140;
                    y -= height;
                    return <rect key={shopIndex} x={index * 18 + 3} y={y} width={12} height={height} rx={2} fill={SHOP_COLORS[shopIndex % SHOP_COLORS.length]} />;
                  })}
                  {(index % 7 === 0 || report.daily.length <= 10) && (
                    <text x={index * 18 + 9} y={165} fontSize="10" textAnchor="middle" fill="currentColor" opacity="0.6">
                      {day.day.slice(8)}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        </div>
        <div className="legend">
          {report.shops.map((shop, index) => (
            <span key={shop.shopId}>
              <i style={{ background: SHOP_COLORS[index % SHOP_COLORS.length] }} />
              {shop.name}
            </span>
          ))}
        </div>
      </section>

      {report.expenseByCategory.length > 0 && (
        <section className="card list-card">
          <h2>{r.expenseTypes}</h2>
          {report.expenseByCategory.map(([category, amount]) => (
            <div key={category} className="list-row">
              <span>{t.money.categories[category as keyof typeof t.money.categories] ?? category}</span>
              <strong>{formatMoney(amount)}</strong>
            </div>
          ))}
        </section>
      )}

      <section className="card list-card">
        <h2>{r.stockValue}</h2>
        <div className="list-row">
          <span>{formatDay(today, lang)}</span>
          <strong>{formatMoney(report.stockValuePaise)}</strong>
        </div>
        {report.itemsWithoutCost > 0 && <span className="notice warn">{fill(r.itemsNoCost, { n: report.itemsWithoutCost })}</span>}
      </section>

      {report.topItems.length > 0 && (
        <section className="card list-card">
          <h2>{r.topItems}</h2>
          {report.topItems.map((item) => (
            <div key={item.name} className="list-row">
              <span>{item.name}</span>
              <strong>{item.quantity}</strong>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
