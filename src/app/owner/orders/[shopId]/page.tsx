import Link from "next/link";
import { notFound } from "next/navigation";
import { OrderEditorClient } from "@/components/order-editor-client";
import { deliveryDateFor, isDateString } from "@/lib/dates";
import { getDict } from "@/server/lang";
import { getOrderView } from "@/server/orders";
import { requireOwner } from "@/server/session";

/** The owner uses the same screen to check an order, change it, or type in a paper list. */
export default async function OwnerOrderPage({ params, searchParams }: { params: Promise<{ shopId: string }>; searchParams: Promise<{ date?: string }> }) {
  await requireOwner();
  const { shopId } = await params;
  const { date: asked } = await searchParams;
  const date = isDateString(asked) ? asked : deliveryDateFor();
  const { lang, t } = await getDict();
  const view = await getOrderView(shopId, date);
  if (!view) notFound();
  return (
    <div className="stack">
      <div className="row">
        <Link href={`/owner?date=${date}`} className="btn secondary small">← {t.back}</Link>
        <strong>{view.shopName}</strong>
      </div>
      {/* The key resets the editor when the server data changes. */}
      <OrderEditorClient key={view.updatedAt ?? "new"} view={view} t={t.order} lang={lang} mode="owner" />
    </div>
  );
}
