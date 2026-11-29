import Link from "next/link";
import { UpiImportForm } from "@/components/upi-import";
import { getDb } from "@/server/db";
import { getDict } from "@/server/lang";
import { requireOwner } from "@/server/session";

export default async function ImportPage() {
  await requireOwner();
  const { t } = await getDict();
  const db = getDb();
  const accounts = await db.account.findMany({ where: { kind: "BANK", active: true, shopId: { not: null } }, orderBy: { name: "asc" }, select: { id: true, name: true, shopId: true } });
  const closes = await db.dailyClose.findMany({ where: { shopId: { in: accounts.map((account) => account.shopId!) }, upiPaise: { not: null } }, select: { shopId: true, salesDate: true, upiPaise: true } });
  const existing = Object.fromEntries(closes.map((close) => [`${close.shopId}:${close.salesDate.toISOString().slice(0, 10)}`, close.upiPaise ?? 0]));
  return (
    <div className="stack">
      <div className="row">
        <Link prefetch={false} href="/owner/money" className="btn secondary small">← {t.back}</Link>
      </div>
      <h1>{t.upiImport.title}</h1>
      {accounts.length === 0 ? <p className="notice warn">{t.errors.noBankForShop}</p> : <UpiImportForm t={t.upiImport} accounts={accounts.map((account) => ({ id: account.id, name: account.name, shopId: account.shopId! }))} existing={existing} />}
    </div>
  );
}
