import Link from "next/link";
import { TransferForm } from "@/components/money-forms";
import { istToday } from "@/lib/dates";
import { getDict } from "@/server/lang";
import { accountBalances } from "@/server/money";
import { requireOwner } from "@/server/session";

export default async function TransferPage() {
  await requireOwner();
  const { t } = await getDict();
  const accounts = await accountBalances();
  return (
    <div className="stack">
      <div className="row">
        <Link prefetch={false} href="/owner/money" className="btn secondary small">← {t.back}</Link>
      </div>
      <h1>{t.money.transfer}</h1>
      <TransferForm t={t.money} today={istToday()} accounts={accounts.map(({ id, name, balancePaise }) => ({ id, name, balancePaise }))} />
    </div>
  );
}
