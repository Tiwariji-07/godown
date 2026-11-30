import Link from "next/link";
import { notFound } from "next/navigation";
import { buyerOpeningAction, receiveFromBuyerAction, reverseSaleAction } from "@/app/actions";
import { BuyerForm, BuyerPriceForm } from "@/components/buyer-forms";
import { PartyMoneyForm, TwoTapButton } from "@/components/dues-forms";
import { formatDay, fromDbDate, istToday } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { reminderLink } from "@/lib/whatsapp";
import { getDb } from "@/server/db";
import { getDict } from "@/server/lang";
import { buyerDues, paidOf } from "@/server/ledger";
import { accountBalances } from "@/server/money";
import { suggestedPrice } from "@/server/sales";
import { requireOwner } from "@/server/session";

export default async function BuyerPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string }> }) {
  await requireOwner();
  const { id } = await params;
  const { saved } = await searchParams;
  const { lang, t } = await getDict();
  const b = t.buyers;
  const db = getDb();
  const [buyer, items, accounts, dues] = await Promise.all([
    db.buyer.findUnique({
      where: { id },
      include: {
        prices: { include: { item: { select: { name: true } }, unit: { select: { name: true } } } },
        sales: { orderBy: [{ saleDate: "desc" }, { createdAt: "desc" }], take: 40, include: { allocations: true, _count: { select: { lines: true } } } },
        payments: { orderBy: [{ date: "desc" }, { createdAt: "desc" }], take: 30, include: { account: { select: { name: true } }, reversedBy: { select: { id: true } } } },
      },
    }),
    db.item.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true, localNames: true, avgCost: true, units: { orderBy: { factor: "asc" }, select: { id: true, name: true, factor: true } } } }),
    accountBalances(),
    buyerDues(),
  ]);
  if (!buyer) notFound();
  const due = dues.find((row) => row.id === id);
  const fixed = new Map(buyer.prices.map((price) => [`${price.itemId}:${price.unitId}`, price.pricePaise]));
  const options = items.map((item) => ({ id: item.id, name: item.name, localNames: item.localNames, units: item.units.map((unit) => ({ ...unit, suggestedPaise: suggestedPrice(item.avgCost, unit.factor, buyer.marginBps, fixed.get(`${item.id}:${unit.id}`)) })) }));
  const accountOptions = accounts.map(({ id: accountId, name }) => ({ id: accountId, name }));
  const moneyLabels = { amount: t.money.amount, account: t.money.account, date: t.money.date, note: t.money.note };

  return (
    <div className="stack">
      <div className="row">
        <Link prefetch={false} href="/owner/buyers" className="btn secondary small">← {t.back}</Link>
        <Link prefetch={false} href={`/owner/buyers/${buyer.id}/sale`} className="btn small">+ {b.newSale}</Link>
      </div>
      <h1>{buyer.name}</h1>
      {saved === "sale" && <p className="notice">{b.savedSale}</p>}
      <div className="card dark progress-card">
        <div className="row">
          <span>{t.dues.theyOwe}</span>
          <strong className="big-number">{formatMoney(due?.duePaise ?? 0)}</strong>
        </div>
        {(due?.creditPaise ?? 0) > 0 && (
          <div className="row">
            <span>{t.dues.credit}</span>
            <strong>{formatMoney(due?.creditPaise ?? 0)}</strong>
          </div>
        )}
        {buyer.phone && (due?.duePaise ?? 0) > 0 && (
          <a className="wa-link light" href={reminderLink(buyer.phone, t.dues.remindText, { name: buyer.name, shop: t.appName, amountPaise: due?.duePaise ?? 0 })} target="_blank" rel="noreferrer">
            {t.dues.remind} →
          </a>
        )}
      </div>

      <section className="card stack">
        <h2>{t.money.receive}</h2>
        <PartyMoneyForm action={receiveFromBuyerAction} partyId={buyer.id} accounts={accountOptions} today={istToday()} labels={{ ...moneyLabels, submit: t.money.receive }} savedLabel={t.saved} />
      </section>

      <section className="card list-card">
        <h2>{b.sales}</h2>
        {buyer.sales.map((sale) => {
          const saleDue = sale.totalPaise - paidOf(sale.allocations);
          return (
            <div key={sale.id} className={`list-row${sale.reversedAt ? " reversed" : ""}`}>
              <div className="list-main">
                <strong>{sale.kind === "OPENING" ? b.opening : `${sale._count.lines} ${t.purchase.items}`}</strong>
                <span className="muted">{formatDay(fromDbDate(sale.saleDate), lang)}{sale.note ? ` · ${sale.note}` : ""}</span>
              </div>
              <div className="list-end">
                <strong>{formatMoney(sale.totalPaise)}</strong>
                {sale.reversedAt ? <span className="pill muted">{t.dues.cancelled}</span> : saleDue > 0 ? <span className="pill warn">{b.due} {formatMoney(saleDue)}</span> : <span className="pill good">{t.purchase.paid}</span>}
                {!sale.reversedAt && <TwoTapButton action={reverseSaleAction} id={sale.id} label={b.cancelSale} confirmLabel={t.dues.cancelAgain} />}
              </div>
            </div>
          );
        })}
      </section>

      <section className="card list-card">
        <h2>{t.dues.payments}</h2>
        {buyer.payments.map((payment) => (
          <div key={payment.id} className={`list-row${payment.reversedBy ? " reversed" : ""}`}>
            <div className="list-main">
              <strong>{payment.reversesId ? t.money.reversal : t.money.kinds.BUYER_PAYMENT}</strong>
              <span className="muted">
                {formatDay(fromDbDate(payment.date), lang)} · {payment.account.name}
              </span>
            </div>
            <strong className="money-in">{formatMoney(payment.amountPaise)}</strong>
          </div>
        ))}
      </section>

      <details className="card">
        <summary>{b.prices}</summary>
        <div className="list-card">
          {buyer.prices.map((price) => (
            <div key={price.id} className="list-row">
              <span>
                {price.item.name} · {price.unit.name}
              </span>
              <strong>{formatMoney(price.pricePaise)}</strong>
            </div>
          ))}
        </div>
        <BuyerPriceForm t={b} buyerId={buyer.id} items={options} savedLabel={t.saved} />
      </details>

      <details className="card">
        <summary>{b.opening}</summary>
        <PartyMoneyForm action={buyerOpeningAction} partyId={buyer.id} accounts={accountOptions} today={istToday()} labels={{ ...moneyLabels, submit: b.opening }} savedLabel={t.saved} showAccount={false} />
      </details>

      <details className="card">
        <summary>{t.money.edit}</summary>
        <BuyerForm t={b} saveLabel={t.save} buyer={buyer} activeLabel={t.money.active} savedLabel={t.saved} />
      </details>
    </div>
  );
}
