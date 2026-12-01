import Link from "@/components/nav-link";
import { ExpenseForm } from "@/components/money-forms";
import { istToday } from "@/lib/dates";
import { getDb } from "@/server/db";
import { getDict } from "@/server/lang";
import { accountBalances, EXPENSE_CATEGORIES } from "@/server/money";
import { requireOwner } from "@/server/session";

export default async function ExpensePage() {
  await requireOwner();
  const { t } = await getDict();
  const [accounts, shops] = await Promise.all([accountBalances(), getDb().shop.findMany({ where: { active: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true } })]);
  return (
    <div className="stack">
      <div className="row">
        <Link href="/owner/money" className="btn secondary small">← {t.back}</Link>
      </div>
      <h1>{t.money.expense}</h1>
      <ExpenseForm t={t.money} today={istToday()} accounts={accounts.map(({ id, name, kind, shopId }) => ({ id, name, kind, shopId }))} shops={shops} categories={[...EXPENSE_CATEGORIES]} />
    </div>
  );
}
