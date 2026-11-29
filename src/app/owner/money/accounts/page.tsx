import Link from "next/link";
import { AccountForm } from "@/components/money-forms";
import { formatMoney } from "@/lib/money";
import { getDb } from "@/server/db";
import { getDict } from "@/server/lang";
import { accountBalances } from "@/server/money";
import { requireOwner } from "@/server/session";

export default async function AccountsPage() {
  await requireOwner();
  const { t } = await getDict();
  const [accounts, shops] = await Promise.all([accountBalances(), getDb().shop.findMany({ where: { active: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true } })]);
  return (
    <div className="stack">
      <div className="row">
        <Link prefetch={false} href="/owner/money" className="btn secondary small">← {t.back}</Link>
      </div>
      <h1>{t.money.accounts}</h1>
      <div className="card list-card">
        {accounts.map((account) => (
          <div key={account.id} className="list-row">
            <div className="list-main">
              <strong>{account.name}</strong>
              <span className="muted">
                {t.money[account.kind]}
                {account.shop ? ` · ${t.money.linkedShop}: ${account.shop.name}` : ""}
              </span>
            </div>
            <strong>{formatMoney(account.balancePaise)}</strong>
          </div>
        ))}
      </div>
      <h2>{t.money.addAccount}</h2>
      <AccountForm t={t.money} shops={shops} savedLabel={t.saved} />
    </div>
  );
}
