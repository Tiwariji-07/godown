import Link from "next/link";
import { PurchaseForm } from "@/components/purchase-form";
import { istToday } from "@/lib/dates";
import { getDb } from "@/server/db";
import { getDict } from "@/server/lang";
import { accountBalances } from "@/server/money";
import { requireOwner } from "@/server/session";

export default async function NewPurchasePage() {
  await requireOwner();
  const { t } = await getDict();
  const db = getDb();
  const [items, suppliers, accounts] = await Promise.all([
    db.item.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true, localNames: true, costPaise: true, units: { orderBy: { factor: "asc" }, select: { id: true, name: true, factor: true } } } }),
    db.supplier.findMany({ orderBy: { name: "asc" }, select: { name: true } }),
    accountBalances(),
  ]);
  return (
    <div className="stack">
      <div className="row">
        <Link prefetch={false} href="/owner/items" className="btn secondary small">← {t.back}</Link>
      </div>
      <h1>{t.purchase.title}</h1>
      <PurchaseForm
        t={t.purchase}
        today={istToday()}
        items={items}
        suppliers={suppliers.map((supplier) => supplier.name)}
        accounts={accounts.map((account) => ({ id: account.id, name: account.name }))}
      />
    </div>
  );
}
