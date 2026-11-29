import Link from "next/link";
import { notFound } from "next/navigation";
import { ItemForm } from "@/components/item-form";
import { unitsToText } from "@/lib/units";
import { getDb } from "@/server/db";
import { getDict } from "@/server/lang";
import { requireOwner } from "@/server/session";

const DEFAULT_CATEGORIES = ["Pan masala", "Cigarette", "Tobacco", "Supari", "Cold drink", "Snacks", "Other"];

export default async function ItemPage({ params }: { params: Promise<{ id: string }> }) {
  await requireOwner();
  const { id } = await params;
  const { t } = await getDict();
  const used = await getDb().item.findMany({ where: { category: { not: "" } }, distinct: ["category"], select: { category: true } });
  const categories = [...new Set([...DEFAULT_CATEGORIES, ...used.map((row) => row.category)])].sort((a, b) => a.localeCompare(b));
  const item =
    id === "new"
      ? null
      : await getDb().item.findUnique({ where: { id }, select: { id: true, name: true, localNames: true, category: true, rack: true, sortOrder: true, active: true, photoType: true, photoVersion: true, units: { select: { name: true, factor: true } } } });
  if (id !== "new" && !item) notFound();
  return (
    <div className="stack">
      <div className="row">
        <Link prefetch={false} href="/owner/items" className="btn secondary small">← {t.back}</Link>
        <h1>{item ? t.items.edit : t.items.add}</h1>
      </div>
      <ItemForm
        t={t.items}
        saveLabel={t.save}
        categories={categories}
        item={
          item
            ? { id: item.id, name: item.name, localNames: item.localNames.join(", "), category: item.category, rack: item.rack, sortOrder: item.sortOrder, active: item.active, units: unitsToText(item.units), photoUrl: item.photoType ? `/api/items/${item.id}/photo?v=${item.photoVersion}` : null }
            : null
        }
      />
    </div>
  );
}
