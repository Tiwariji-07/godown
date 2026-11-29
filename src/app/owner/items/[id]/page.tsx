import Link from "next/link";
import { notFound } from "next/navigation";
import { ItemForm } from "@/components/item-form";
import { unitsToText } from "@/lib/units";
import { getDb } from "@/server/db";
import { getDict } from "@/server/lang";
import { requireOwner } from "@/server/session";

export default async function ItemPage({ params }: { params: Promise<{ id: string }> }) {
  await requireOwner();
  const { id } = await params;
  const { t } = await getDict();
  const item =
    id === "new"
      ? null
      : await getDb().item.findUnique({ where: { id }, select: { id: true, name: true, localNames: true, rack: true, sortOrder: true, active: true, photoType: true, photoVersion: true, units: { select: { name: true, factor: true } } } });
  if (id !== "new" && !item) notFound();
  return (
    <div className="stack">
      <div className="row">
        <Link href="/owner/items" className="btn secondary small">← {t.back}</Link>
        <h1>{item ? t.items.edit : t.items.add}</h1>
      </div>
      <ItemForm
        t={t.items}
        saveLabel={t.save}
        item={
          item
            ? { id: item.id, name: item.name, localNames: item.localNames.join(", "), rack: item.rack, sortOrder: item.sortOrder, active: item.active, units: unitsToText(item.units), photoUrl: item.photoType ? `/api/items/${item.id}/photo?v=${item.photoVersion}` : null }
            : null
        }
      />
    </div>
  );
}
