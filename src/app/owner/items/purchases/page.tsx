import Link from "next/link";
import { formatDay, fromDbDate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { getDb } from "@/server/db";
import { getDict } from "@/server/lang";
import { requireOwner } from "@/server/session";

export default async function PurchasesPage() {
  await requireOwner();
  const { lang, t } = await getDict();
  const purchases = await getDb().purchase.findMany({
    orderBy: [{ billDate: "desc" }, { createdAt: "desc" }],
    take: 60,
    select: { id: true, billDate: true, totalPaise: true, paidPaise: true, note: true, photoType: true, supplier: { select: { name: true } }, _count: { select: { lines: true } } },
  });
  return (
    <div className="stack">
      <div className="row">
        <Link prefetch={false} href="/owner/items" className="btn secondary small">← {t.back}</Link>
        <Link prefetch={false} href="/owner/items/purchase" className="btn small">+ {t.stock.purchase}</Link>
      </div>
      <h1>{t.purchase.list}</h1>
      {purchases.length === 0 ? (
        <p className="notice warn">{t.purchase.empty}</p>
      ) : (
        <div className="card list-card">
          {purchases.map((purchase) => {
            const due = purchase.totalPaise - purchase.paidPaise;
            return (
              <div key={purchase.id} className="list-row">
                <div className="list-main">
                  <strong>{purchase.supplier.name}</strong>
                  <span className="muted">
                    {formatDay(fromDbDate(purchase.billDate), lang)} · {purchase._count.lines} {t.purchase.items}
                    {purchase.note ? ` · ${purchase.note}` : ""}
                  </span>
                  {purchase.photoType && (
                    <a className="open-link" href={`/api/purchases/${purchase.id}/photo`} target="_blank" rel="noreferrer">{t.purchase.photo} ›</a>
                  )}
                </div>
                <div className="list-end">
                  <strong>{formatMoney(purchase.totalPaise)}</strong>
                  {due > 0 ? <span className="pill warn">{t.purchase.due} {formatMoney(due)}</span> : <span className="pill good">{t.purchase.paid}</span>}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
