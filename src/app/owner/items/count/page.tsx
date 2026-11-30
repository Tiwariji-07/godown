import Link from "next/link";
import { reverseCountAction } from "@/app/actions";
import { CountForm } from "@/components/count-form";
import { TwoTapButton } from "@/components/dues-forms";
import { formatDay, formatTime, fromDbDate } from "@/lib/dates";
import { getDb } from "@/server/db";
import { getDict } from "@/server/lang";
import { requireOwner } from "@/server/session";
import { stockLevels } from "@/server/stock";

export default async function CountPage() {
  await requireOwner();
  const { lang, t } = await getDict();
  const [items, stock, counts] = await Promise.all([
    getDb().item.findMany({ where: { active: true }, orderBy: [{ rack: "asc" }, { name: "asc" }], select: { id: true, name: true, rack: true, units: { orderBy: { factor: "desc" }, select: { id: true, name: true, factor: true } } } }),
    stockLevels(),
    getDb().stockCount.findMany({ orderBy: { at: "desc" }, take: 5, include: { _count: { select: { moves: true } }, createdBy: { select: { name: true } } } }),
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
      {counts.length > 0 && (
        <details className="card">
          <summary>{t.stock.recentCounts}</summary>
          {counts.map((count) => (
            <div key={count.id} className={`list-row${count.reversedAt ? " reversed" : ""}`}>
              <div className="list-main">
                <strong>
                  {formatDay(fromDbDate(count.at), lang)} {formatTime(count.at, lang)}
                </strong>
                <span className="muted">
                  {count.createdBy.name} · {count._count.moves}
                </span>
              </div>
              {count.reversedAt ? <span className="pill muted">{t.purchase.cancelled}</span> : <TwoTapButton action={reverseCountAction} id={count.id} label={t.stock.cancelCount} confirmLabel={t.dues.cancelAgain} />}
            </div>
          ))}
        </details>
      )}
      <CountForm t={t.count} pickT={t.pick} items={items.map((item) => ({ ...item, expectedBase: stock.get(item.id) ?? 0 }))} />
    </div>
  );
}
