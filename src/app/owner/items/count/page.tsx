import Link from "next/link";
import { CountForm } from "@/components/count-form";
import { getDb } from "@/server/db";
import { getDict } from "@/server/lang";
import { requireOwner } from "@/server/session";
import { stockLevels } from "@/server/stock";

export default async function CountPage() {
  await requireOwner();
  const { t } = await getDict();
  const [items, stock] = await Promise.all([
    getDb().item.findMany({ where: { active: true }, orderBy: [{ rack: "asc" }, { name: "asc" }], select: { id: true, name: true, rack: true, units: { orderBy: { factor: "desc" }, select: { id: true, name: true, factor: true } } } }),
    stockLevels(),
  ]);
  // Items with no rack come last, so the walk goes rack by rack.
  items.sort((a, b) => (a.rack === "" ? 1 : 0) - (b.rack === "" ? 1 : 0));
  return (
    <div className="stack">
      <div className="row">
        <Link prefetch={false} href="/owner/items" className="btn secondary small">← {t.back}</Link>
      </div>
      <h1>{t.count.title}</h1>
      <p className="muted">{t.count.hint}</p>
      <CountForm t={t.count} pickT={t.pick} items={items.map((item) => ({ ...item, expectedBase: stock.get(item.id) ?? 0 }))} />
    </div>
  );
}
