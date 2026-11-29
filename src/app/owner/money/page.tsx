import Link from "next/link";
import { ReverseButton } from "@/components/money-forms";
import { formatDay, fromDbDate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { getDb } from "@/server/db";
import { getDict } from "@/server/lang";
import { accountBalances } from "@/server/money";
import { requireOwner } from "@/server/session";

export default async function MoneyPage({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  await requireOwner();
  const { saved } = await searchParams;
  const { lang, t } = await getDict();
  const m = t.money;
  const [accounts, entries] = await Promise.all([
    accountBalances(),
    getDb().moneyEntry.findMany({
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      take: 40,
      select: { id: true, date: true, amountPaise: true, kind: true, category: true, note: true, closeId: true, reversesId: true, account: { select: { name: true } }, shop: { select: { name: true } }, reversedBy: { select: { id: true } } },
    }),
  ]);
  const total = accounts.reduce((sum, account) => sum + account.balancePaise, 0);
  const label = (entry: (typeof entries)[number]) => {
    if (entry.kind === "EXPENSE") return `${m.kinds.EXPENSE}: ${m.categories[entry.category as keyof typeof m.categories] ?? entry.category}`;
    if (entry.kind === "SUPPLIER_PAYMENT" || entry.kind === "BUYER_PAYMENT") return `${m.kinds[entry.kind]}: ${entry.category}`;
    return m.kinds[entry.kind];
  };

  return (
    <div className="stack">
      <div className="page-head">
        <h1>{m.title}</h1>
        <Link prefetch={false} className="btn secondary small" href="/owner/reports">{m.reports} →</Link>
      </div>
      {saved === "expense" && <p className="notice">{m.savedExpense}</p>}
      {saved === "transfer" && <p className="notice">{m.savedTransfer}</p>}
      {saved === "income" && <p className="notice">{m.savedIncome}</p>}
      {saved === "import" && <p className="notice">{m.savedImport}</p>}

      <div className="card dark balance-card">
        <span>{m.total}</span>
        <strong className="big-number">{formatMoney(total)}</strong>
        <div className="balance-list">
          {accounts.map((account) => (
            <div key={account.id} className="row">
              <span>{account.name}</span>
              <strong>{formatMoney(account.balancePaise)}</strong>
            </div>
          ))}
        </div>
      </div>

      <Link prefetch={false} className="btn block big" href="/owner/money/close">{m.closeDay} →</Link>
      <div className="action-grid">
        <Link prefetch={false} className="btn secondary" href="/owner/money/expense">− {m.expense}</Link>
        <Link prefetch={false} className="btn secondary" href="/owner/money/income">+ {m.income}</Link>
        <Link prefetch={false} className="btn secondary" href="/owner/money/transfer">⇄ {m.transfer}</Link>
        <Link prefetch={false} className="btn secondary" href="/owner/money/dues">{m.dues}</Link>
        <Link prefetch={false} className="btn secondary" href="/owner/money/accounts">{m.accounts}</Link>
        <Link prefetch={false} className="btn secondary" href="/owner/money/import">{m.importUpi}</Link>
      </div>

      <section className="card list-card">
        <h2>{m.recent}</h2>
        {entries.length === 0 && <p className="muted">{m.empty}</p>}
        {entries.map((entry) => {
          const reversed = Boolean(entry.reversedBy);
          const canReverse = !reversed && !entry.reversesId && !entry.closeId;
          return (
            <div key={entry.id} className={`list-row${reversed ? " reversed" : ""}`}>
              <div className="list-main">
                <strong>{entry.reversesId ? `${m.reversal}: ${label(entry)}` : label(entry)}</strong>
                <span className="muted">
                  {formatDay(fromDbDate(entry.date), lang)} · {entry.account.name}
                  {entry.shop ? ` · ${entry.shop.name}` : ""}
                  {entry.note ? ` · ${entry.note}` : ""}
                </span>
              </div>
              <div className="list-end">
                <strong className={entry.amountPaise > 0 ? "money-in" : "money-out"}>{entry.amountPaise > 0 ? "+" : ""}{formatMoney(entry.amountPaise)}</strong>
                {reversed && <span className="pill muted">{m.reversed}</span>}
                {canReverse && <ReverseButton entryId={entry.id} label={m.reverse} confirmLabel={m.reverseAgain} />}
              </div>
            </div>
          );
        })}
      </section>
    </div>
  );
}
