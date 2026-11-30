import Link from "next/link";
import { formatDay, formatTime, fromDbDate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { getDb } from "@/server/db";
import { getDict } from "@/server/lang";
import { requireOwner } from "@/server/session";

/** Every change to a money value: who, when, the old value and the new value. */
export default async function HistoryPage() {
  await requireOwner();
  const { lang, t } = await getDict();
  const logs = await getDb().auditLog.findMany({ orderBy: { at: "desc" }, take: 100, include: { user: { select: { name: true } } } });
  const db = getDb();
  const closeIds = logs.filter((log) => log.entity === "DailyClose").map((log) => log.entityId);
  const closes = await db.dailyClose.findMany({ where: { id: { in: closeIds } }, select: { id: true, salesDate: true, shop: { select: { name: true } } } });
  const closeById = new Map(closes.map((close) => [close.id, close]));
  const show = (value: string | null) => (value === null ? "—" : formatMoney(Number(value)));
  return (
    <div className="stack">
      <div className="row">
        <Link prefetch={false} href="/owner/more" className="btn secondary small">← {t.back}</Link>
      </div>
      <h1>{t.history.title}</h1>
      <section className="card list-card">
        {logs.length === 0 && <p className="muted">{t.history.empty}</p>}
        {logs.map((log) => {
          const close = closeById.get(log.entityId);
          return (
            <div key={log.id} className="list-row">
              <div className="list-main">
                <strong>
                  {t.history.fields[log.field] ?? log.field}
                  {close ? ` · ${close.shop.name} · ${formatDay(fromDbDate(close.salesDate), lang)}` : ""}
                </strong>
                <span className="muted">
                  {log.user.name} · {formatDay(fromDbDate(log.at), lang)} {formatTime(log.at, lang)}
                </span>
              </div>
              <div className="list-end">
                <strong>
                  {show(log.oldValue)} → {show(log.newValue)}
                </strong>
              </div>
            </div>
          );
        })}
      </section>
    </div>
  );
}
