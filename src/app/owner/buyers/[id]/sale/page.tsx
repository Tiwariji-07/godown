import Link from "next/link";
import { notFound } from "next/navigation";
import { SaleForm } from "@/components/buyer-forms";
import { istToday } from "@/lib/dates";
import { getDb } from "@/server/db";
import { getDict } from "@/server/lang";
import { accountBalances } from "@/server/money";
import { suggestedPrice } from "@/server/sales";
import { requireOwner } from "@/server/session";

export default async function NewSalePage({ params }: { params: Promise<{ id: string }> }) {
  await requireOwner();
  const { id } = await params;
  const { t } = await getDict();
  const db = getDb();
  const [buyer, items, accounts] = await Promise.all([
    db.buyer.findUnique({ where: { id }, include: { prices: true } }),
    db.item.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true, localNames: true, avgCost: true, units: { orderBy: { factor: "asc" }, select: { id: true, name: true, factor: true } } } }),
    accountBalances(),
  ]);
  if (!buyer) notFound();
  const fixed = new Map(buyer.prices.map((price) => [`${price.itemId}:${price.unitId}`, price.pricePaise]));
  return (
    <div className="stack">
      <div className="row">
        <Link prefetch={false} href={`/owner/buyers/${buyer.id}`} className="btn secondary small">← {t.back}</Link>
      </div>
      <h1>
        {t.buyers.saleTo} {buyer.name}
      </h1>
      <SaleForm
        t={t.buyers}
        buyerId={buyer.id}
        today={istToday()}
        accounts={accounts.map(({ id: accountId, name }) => ({ id: accountId, name }))}
        items={items.map((item) => ({ id: item.id, name: item.name, localNames: item.localNames, units: item.units.map((unit) => ({ ...unit, suggestedPaise: suggestedPrice(item.avgCost, unit.factor, buyer.marginBps, fixed.get(`${item.id}:${unit.id}`)) })) }))}
      />
    </div>
  );
}
