import Link from "@/components/nav-link";
import { CloseShopForm } from "@/components/money-forms";
import { addDays, formatDay, isDateString, istToday, toDbDate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { getDb } from "@/server/db";
import { getDict } from "@/server/lang";
import { requireOwner } from "@/server/session";

/**
 * Close the day for one sales date. The default is yesterday: the cash of a day's sales reaches
 * the godown with the next morning's delivery.
 */
export default async function ClosePage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  await requireOwner();
  const { date: asked } = await searchParams;
  const date = isDateString(asked) ? asked : addDays(istToday(), -1);
  const { lang, t } = await getDict();
  const db = getDb();
  const [shops, closes, banks, cashAccounts] = await Promise.all([
    db.shop.findMany({ where: { active: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true } }),
    db.dailyClose.findMany({ where: { salesDate: toDbDate(date) } }),
    db.account.findMany({ where: { kind: "BANK", active: true, shopId: { not: null } }, select: { shopId: true } }),
    // Sorted backwards: the Map keeps the last account of each shop, which is the one shopCashAccount picks.
    db.account.findMany({ where: { kind: "CASH", active: true, shopId: { not: null } }, orderBy: [{ sortOrder: "desc" }, { name: "desc" }], select: { shopId: true, name: true } }),
  ]);
  const cashAccountByShop = new Map(cashAccounts.map((account) => [account.shopId, account.name]));
  const closeByShop = new Map(closes.map((close) => [close.shopId, close]));
  const hasBank = new Set(banks.map((bank) => bank.shopId));
  const cashTotal = closes.reduce((sum, close) => sum + (close.ownerCashPaise ?? 0), 0);
  const upiTotal = closes.reduce((sum, close) => sum + (close.upiPaise ?? 0), 0);

  return (
    <div className="stack">
      <div className="row">
        <Link href="/owner/money" className="btn secondary small">← {t.back}</Link>
        <div className="row date-nav">
          <Link className="btn secondary small" href={`/owner/money/close?date=${addDays(date, -1)}`} aria-label={t.today.prev}>←</Link>
          <Link className="btn secondary small" href={`/owner/money/close?date=${addDays(date, 1)}`} aria-label={t.today.next}>→</Link>
        </div>
      </div>
      <h1>
        {t.money.salesOf} {formatDay(date, lang)}
      </h1>
      <div className="card dark progress-card">
        <div className="row">
          <span>{t.money.cash}</span>
          <strong>{formatMoney(cashTotal)}</strong>
        </div>
        <div className="row">
          <span>UPI</span>
          <strong>{formatMoney(upiTotal)}</strong>
        </div>
      </div>
      {shops.map((shop) => {
        const close = closeByShop.get(shop.id);
        return (
          <CloseShopForm
            key={`${shop.id}:${date}`}
            t={t.money}
            savedLabel={t.saved}
            saveLabel={t.save}
            shop={shop}
            salesDate={date}
            workerCashPaise={close?.workerCashPaise ?? null}
            ownerCashPaise={close?.ownerCashPaise ?? null}
            upiPaise={close?.upiPaise ?? null}
            hasBank={hasBank.has(shop.id)}
            cashAccountName={cashAccountByShop.get(shop.id) ?? null}
          />
        );
      })}
    </div>
  );
}
