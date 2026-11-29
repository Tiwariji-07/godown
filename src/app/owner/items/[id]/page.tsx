import Link from "next/link";
import { notFound } from "next/navigation";
import { ItemForm } from "@/components/item-form";
import { unitsToText } from "@/lib/units";
import { getDb } from "@/server/db";
import { getDict } from "@/server/lang";
import { requireOwner } from "@/server/session";

/** The "buy more below" level in the largest unit that divides it, for the form. */
function reorderOf(item: { reorderBase: number | null; units: { name: string; factor: number }[] }) {
  if (item.reorderBase === null) return { reorder: "", reorderUnit: "" };
  const unit = [...item.units].sort((a, b) => b.factor - a.factor).find((each) => item.reorderBase! % each.factor === 0) ?? item.units[0];
  return { reorder: String(item.reorderBase / unit.factor), reorderUnit: unit.name };
}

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
      : await getDb().item.findUnique({ where: { id }, select: { id: true, name: true, localNames: true, category: true, reorderBase: true, rack: true, sortOrder: true, active: true, photoType: true, photoVersion: true, units: { select: { name: true, factor: true } } } });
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
            ? { id: item.id, name: item.name, localNames: item.localNames.join(", "), category: item.category, ...reorderOf(item), rack: item.rack, sortOrder: item.sortOrder, active: item.active, units: unitsToText(item.units), photoUrl: item.photoType ? `/api/items/${item.id}/photo?v=${item.photoVersion}` : null }
            : null
        }
      />
    </div>
  );
}
