import Link from "next/link";
import { reversePurchaseAction } from "@/app/actions";
import { TwoTapButton } from "@/components/dues-forms";
import { formatDay, fromDbDate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { getDb } from "@/server/db";
import { getDict } from "@/server/lang";
import { paidOf } from "@/server/ledger";
import { requireOwner } from "@/server/session";

export default async function PurchasesPage() {
  await requireOwner();
  const { lang, t } = await getDict();
  const purchases = await getDb().purchase.findMany({
    orderBy: [{ billDate: "desc" }, { createdAt: "desc" }],
    take: 80,
    select: { id: true, kind: true, billNumber: true, billDate: true, totalPaise: true, note: true, photoType: true, reversedAt: true, supplier: { select: { id: true, name: true } }, shop: { select: { name: true } }, allocations: true, _count: { select: { lines: true } } },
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
            const due = purchase.totalPaise - paidOf(purchase.allocations);
            return (
              <div key={purchase.id} className={`list-row${purchase.reversedAt ? " reversed" : ""}`}>
                <div className="list-main">
                  <Link prefetch={false} href={`/owner/money/suppliers/${purchase.supplier.id}`}>
                    <strong>{purchase.supplier.name}</strong>
                  </Link>
                  <span className="muted">
                    {formatDay(fromDbDate(purchase.billDate), lang)} · {purchase.kind === "GODOWN" ? `${purchase._count.lines} ${t.purchase.items}` : t.purchase.kinds[purchase.kind]}
                    {purchase.shop ? ` · ${purchase.shop.name}` : ""}
                    {purchase.billNumber ? ` · #${purchase.billNumber}` : ""}
                    {purchase.note ? ` · ${purchase.note}` : ""}
                  </span>
                  {purchase.photoType && (
                    <a className="open-link" href={`/api/purchases/${purchase.id}/photo`} target="_blank" rel="noreferrer">{t.purchase.photo} ›</a>
                  )}
                </div>
                <div className="list-end">
                  <strong>{formatMoney(purchase.totalPaise)}</strong>
                  {purchase.reversedAt ? (
                    <span className="pill muted">{t.purchase.cancelled}</span>
                  ) : due > 0 ? (
                    <span className="pill warn">{t.purchase.due} {formatMoney(due)}</span>
                  ) : (
                    <span className="pill good">{t.purchase.paid}</span>
                  )}
                  {!purchase.reversedAt && <TwoTapButton action={reversePurchaseAction} id={purchase.id} label={t.dues.cancelBill} confirmLabel={t.dues.cancelAgain} />}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
