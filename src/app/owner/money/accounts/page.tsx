import Link from "next/link";
import { AccountEditForm, AccountForm } from "@/components/money-forms";
import { istToday } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { getDb } from "@/server/db";
import { getDict } from "@/server/lang";
import { accountBalances, CASH_ACCOUNT } from "@/server/money";
import { requireOwner } from "@/server/session";

export default async function AccountsPage() {
  await requireOwner();
  const { t } = await getDict();
  const db = getDb();
  await accountBalances();
  const [accounts, sums, shops] = await Promise.all([
    db.account.findMany({ orderBy: [{ active: "desc" }, { sortOrder: "asc" }, { name: "asc" }], include: { shop: { select: { name: true } } } }),
    db.moneyEntry.groupBy({ by: ["accountId"], _sum: { amountPaise: true } }),
    db.shop.findMany({ where: { active: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true } }),
  ]);
  const balance = new Map(sums.map((row) => [row.accountId, row._sum.amountPaise ?? 0]));
  return (
    <div className="stack">
      <div className="row">
        <Link prefetch={false} href="/owner/money" className="btn secondary small">← {t.back}</Link>
      </div>
      <h1>{t.money.accounts}</h1>
      {accounts.map((account) => (
        <details key={account.id} className={`card${account.active ? "" : " inactive-card"}`}>
          <summary className="row">
            <span>
              {account.name}
              <span className="muted">
                {" "}· {t.money[account.kind]}
                {account.shop ? ` · ${account.shop.name}` : ""}
                {account.active ? "" : ` · ${t.money.stopped}`}
              </span>
            </span>
            <strong>{formatMoney(balance.get(account.id) ?? 0)}</strong>
          </summary>
          <AccountEditForm
            t={t.money}
            savedLabel={t.saved}
            saveLabel={t.save}
            today={istToday()}
            account={{ id: account.id, name: account.name, kind: account.kind, shopId: account.shopId, active: account.active, isCash: account.name === CASH_ACCOUNT }}
            shops={shops}
          />
        </details>
      ))}
      <h2>{t.money.addAccount}</h2>
      <AccountForm t={t.money} shops={shops} savedLabel={t.saved} />
    </div>
  );
}
