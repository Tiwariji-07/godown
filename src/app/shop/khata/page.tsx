import { redirect } from "next/navigation";
import { Header } from "@/components/header";
import { CustomerList, NewCustomerForm } from "@/components/khata";
import { WorkerTabs } from "@/components/worker-tabs";
import { formatDay, istToday, toDbDate } from "@/lib/dates";
import { fill } from "@/lib/i18n";
import { formatMoney } from "@/lib/money";
import { getDict } from "@/server/lang";
import { customerBalances, khataSalesDate } from "@/server/khata";
import { requireUser } from "@/server/session";

export default async function KhataPage() {
  const user = await requireUser();
  if (user.role !== "WORKER" || !user.shopId) redirect("/owner/money/dues?tab=customers");
  const { lang, t } = await getDict();
  const customers = await customerBalances(user.shopId);
  const today = toDbDate(istToday()).getTime();
  const total = customers.reduce((sum, row) => sum + Math.max(0, row.balancePaise), 0);
  return (
    <>
      <Header lang={lang} appName={t.appName} who={`${user.name} · ${user.shopName}`} logoutLabel={t.logout} languageLabel={t.otherLanguage} />
      <WorkerTabs t={t.khata} />
      <main className="stack">
        <h1>{t.khata.title}</h1>
        <div className="card dark progress-card">
          <div className="row">
            <span>{t.khata.totalDue}</span>
            <strong className="big-number">{formatMoney(total)}</strong>
          </div>
        </div>
        <p className="muted">{fill(t.khata.forDay, { day: formatDay(khataSalesDate(), lang) })}</p>
        <CustomerList
          t={t.khata}
          customers={customers
            .filter((row) => row.active)
            .map((row) => ({ id: row.id, name: row.name, phone: row.phone, balancePaise: row.balancePaise, old: row.oldestOpen !== null && (today - row.oldestOpen.getTime()) / 86_400_000 > 15 }))}
        />
        <details className="card">
          <summary>+ {t.khata.addCustomer}</summary>
          <NewCustomerForm t={t.khata} />
        </details>
      </main>
    </>
  );
}
