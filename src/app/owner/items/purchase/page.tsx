import Link from "@/components/nav-link";
import { PurchaseForm } from "@/components/purchase-form";
import { istToday } from "@/lib/dates";
import { billReaderEnabled } from "@/server/bill-reader";
import { getDb } from "@/server/db";
import { getDict } from "@/server/lang";
import { accountBalances } from "@/server/money";
import { requireOwner } from "@/server/session";
import { lowStockItems } from "@/server/stock";

export default async function NewPurchasePage({ searchParams }: { searchParams: Promise<{ kind?: string; supplier?: string }> }) {
  await requireOwner();
  const { kind, supplier } = await searchParams;
  const { t } = await getDict();
  const db = getDb();
  const [items, suppliers, accounts, shops, low] = await Promise.all([
    db.item.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true, localNames: true, avgCost: true, units: { orderBy: { factor: "asc" }, select: { id: true, name: true, factor: true } } } }),
    db.supplier.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { name: true } }),
    accountBalances(),
    db.shop.findMany({ where: { active: true }, orderBy: [{ kind: "desc" }, { sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true } }),
    lowStockItems(),
  ]);
  return (
    <div className="stack">
      <div className="row">
        <Link href="/owner/items" className="btn secondary small">← {t.back}</Link>
      </div>
      <h1>{t.purchase.title}</h1>
      <PurchaseForm
        t={t.purchase}
        today={istToday()}
        initialKind={kind === "SHOP_BILL" || kind === "OPENING" ? kind : "GODOWN"}
        initialSupplier={supplier ?? ""}
        items={items}
        suppliers={suppliers.map((row) => row.name)}
        accounts={accounts.map(({ id, name, kind, shopId }) => ({ id, name, kind, shopId }))}
        shops={shops}
        lowStockIds={low}
        readerOn={billReaderEnabled()}
      />
    </div>
  );
}
