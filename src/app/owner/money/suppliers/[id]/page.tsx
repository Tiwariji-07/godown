import Link from "next/link";
import { notFound } from "next/navigation";
import { paySupplierAction, reversePurchaseAction } from "@/app/actions";
import { PartyMoneyForm, TwoTapButton } from "@/components/dues-forms";
import { SupplierEditForm } from "@/components/money-forms";
import { formatDay, fromDbDate, istToday } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { getDb } from "@/server/db";
import { getDict } from "@/server/lang";
import { paidOf, supplierDues } from "@/server/ledger";
import { accountBalances } from "@/server/money";
import { requireOwner } from "@/server/session";

export default async function SupplierPage({ params }: { params: Promise<{ id: string }> }) {
  await requireOwner();
  const { id } = await params;
  const { lang, t } = await getDict();
  const d = t.dues;
  const db = getDb();
  const [supplier, accounts, dues] = await Promise.all([
    db.supplier.findUnique({
      where: { id },
      include: {
        purchases: { orderBy: [{ billDate: "desc" }, { createdAt: "desc" }], take: 60, include: { allocations: true, shop: { select: { name: true } } } },
        payments: { orderBy: [{ date: "desc" }, { createdAt: "desc" }], take: 30, include: { account: { select: { name: true } }, reversedBy: { select: { id: true } } } },
      },
    }),
    accountBalances(),
    supplierDues(),
  ]);
  if (!supplier) notFound();
  const due = dues.find((row) => row.id === id);

  return (
    <div className="stack">
      <div className="row">
        <Link prefetch={false} href="/owner/money/dues" className="btn secondary small">← {t.back}</Link>
        <Link prefetch={false} href={`/owner/items/purchase?kind=OPENING&supplier=${encodeURIComponent(supplier.name)}`} className="btn secondary small">{d.addBill}</Link>
      </div>
      <h1>{supplier.name}</h1>
      <div className="card dark progress-card">
        <div className="row">
          <span>{d.weOwe}</span>
          <strong className="big-number">{formatMoney(due?.duePaise ?? 0)}</strong>
        </div>
        {(due?.creditPaise ?? 0) > 0 && (
          <div className="row">
            <span>{d.credit}</span>
            <strong>{formatMoney(due?.creditPaise ?? 0)}</strong>
          </div>
        )}
      </div>

      <section className="card stack">
        <h2>{t.money.payTitle}</h2>
        <PartyMoneyForm
          action={paySupplierAction}
          partyId={supplier.id}
          accounts={accounts.map(({ id: accountId, name }) => ({ id: accountId, name }))}
          today={istToday()}
          labels={{ amount: t.money.amount, account: t.money.account, date: t.money.date, note: t.money.note, submit: t.money.pay }}
          savedLabel={t.saved}
        />
      </section>

      <section className="card list-card">
        <h2>{d.openBills}</h2>
        {supplier.purchases.map((bill) => {
          const paid = paidOf(bill.allocations);
          const billDue = bill.totalPaise - paid;
          return (
            <div key={bill.id} className={`list-row${bill.reversedAt ? " reversed" : ""}`}>
              <div className="list-main">
                <strong>
                  {t.purchase.kinds[bill.kind]}
                  {bill.billNumber ? ` #${bill.billNumber}` : ""}
                  {bill.shop ? ` · ${bill.shop.name}` : ""}
                </strong>
                <span className="muted">{formatDay(fromDbDate(bill.billDate), lang)}</span>
              </div>
              <div className="list-end">
                <strong>{formatMoney(bill.totalPaise)}</strong>
                {bill.reversedAt ? (
                  <span className="pill muted">{d.cancelled}</span>
                ) : billDue > 0 ? (
                  <span className="pill warn">{t.purchase.due} {formatMoney(billDue)}</span>
                ) : (
                  <span className="pill good">{t.purchase.paid}</span>
                )}
                {!bill.reversedAt && <TwoTapButton action={reversePurchaseAction} id={bill.id} label={d.cancelBill} confirmLabel={d.cancelAgain} />}
              </div>
            </div>
          );
        })}
      </section>

      <section className="card list-card">
        <h2>{d.payments}</h2>
        {supplier.payments.map((payment) => (
          <div key={payment.id} className={`list-row${payment.reversedBy ? " reversed" : ""}`}>
            <div className="list-main">
              <strong>{payment.reversesId ? t.money.reversal : t.money.kinds.SUPPLIER_PAYMENT}</strong>
              <span className="muted">
                {formatDay(fromDbDate(payment.date), lang)} · {payment.account.name}
              </span>
            </div>
            <strong>{formatMoney(-payment.amountPaise)}</strong>
          </div>
        ))}
      </section>

      <details className="card">
        <summary>{t.money.edit}</summary>
        <SupplierEditForm t={d} savedLabel={t.saved} saveLabel={t.save} supplier={supplier} activeLabel={t.money.active} />
      </details>
    </div>
  );
}
