import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Header } from "@/components/header";
import { KhataEntryForm, UndoKhataButton } from "@/components/khata";
import { WorkerTabs } from "@/components/worker-tabs";
import { formatDay, fromDbDate, formatTime } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { reminderLink } from "@/lib/whatsapp";
import { getDb } from "@/server/db";
import { getDict } from "@/server/lang";
import { signedAmount } from "@/server/khata";
import { requireUser } from "@/server/session";

export default async function CustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  if (user.role !== "WORKER" || !user.shopId) redirect("/owner/money/dues?tab=customers");
  const { id } = await params;
  const { lang, t } = await getDict();
  const customer = await getDb().customer.findUnique({ where: { id }, include: { entries: { orderBy: { createdAt: "desc" }, include: { reversedBy: { select: { id: true } } } } } });
  if (!customer || customer.shopId !== user.shopId) notFound();
  const balance = customer.entries.reduce((sum, entry) => sum + signedAmount(entry), 0);
  const kindLabel = { CREDIT: t.khata.credit, REPAYMENT: t.khata.payment, OPENING: t.khata.opening };
  return (
    <>
      <Header lang={lang} appName={t.appName} who={`${user.name} · ${user.shopName}`} logoutLabel={t.logout} languageLabel={t.otherLanguage} />
      <WorkerTabs t={t.khata} />
      <main className="stack">
        <div className="row">
          <Link prefetch={false} href="/shop/khata" className="btn secondary small">← {t.back}</Link>
        </div>
        <h1>{customer.name}</h1>
        <div className="card dark progress-card">
          <div className="row">
            <span>{t.khata.due}</span>
            <strong className="big-number">{formatMoney(balance)}</strong>
          </div>
          {customer.phone && balance > 0 && (
            <a className="wa-link light" href={reminderLink(customer.phone, t.dues.remindText, { name: customer.name, shop: user.shopName ?? "", amountPaise: balance })} target="_blank" rel="noreferrer">
              {t.dues.remind} →
            </a>
          )}
        </div>
        <KhataEntryForm t={t.khata} customerId={customer.id} />
        <section className="card list-card">
          <h2>{t.khata.history}</h2>
          {customer.entries.map((entry) => {
            const amount = signedAmount(entry);
            return (
              <div key={entry.id} className={`list-row${entry.reversedBy ? " reversed" : ""}`}>
                <div className="list-main">
                  <strong>
                    {entry.reversesId ? `${t.khata.undone}: ` : ""}
                    {kindLabel[entry.kind]}
                    {entry.mode ? ` · ${entry.mode === "UPI" ? t.khata.upi : t.khata.cash}` : ""}
                  </strong>
                  <span className="muted">
                    {formatDay(fromDbDate(entry.salesDate), lang)} · {formatTime(entry.createdAt, lang)}
                    {entry.note ? ` · ${entry.note}` : ""}
                  </span>
                </div>
                <div className="list-end">
                  <strong className={amount < 0 ? "money-in" : ""}>{amount > 0 ? "+" : "−"}{formatMoney(Math.abs(amount))}</strong>
                  {!entry.reversesId && !entry.reversedBy && <UndoKhataButton t={t.khata} entryId={entry.id} />}
                </div>
              </div>
            );
          })}
        </section>
      </main>
    </>
  );
}
