"use client";

import { useActionState, useState } from "react";
import { applyUpiImportAction } from "@/app/actions";
import { creditLines, findHeaderRow, parseCsv } from "@/lib/csv";
import type { Dict } from "@/lib/i18n";
import { formatMoney } from "@/lib/money";

/**
 * UPI import: read the bank CSV on the phone, let the owner pick the columns and untick lines that
 * are not sales, then set each day's UPI total. Nothing is sent until "Apply".
 */
export function UpiImportForm({ t, accounts, existing }: { t: Dict["upiImport"]; accounts: { id: string; name: string; shopId: string }[]; existing: Record<string, number> }) {
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? "");
  const [rows, setRows] = useState<string[][]>([]);
  const [columns, setColumns] = useState({ date: 0, amount: 1, text: -1 });
  const [skipped, setSkipped] = useState<Set<number>>(new Set());
  const [state, action, pending] = useActionState(applyUpiImportAction, undefined);

  const header = rows.length ? findHeaderRow(rows) : 0;
  const names = rows[header] ?? [];
  const lines = rows.length ? creditLines(rows.slice(header + 1), columns.date, columns.amount, columns.text < 0 ? null : columns.text) : [];
  const byDay = new Map<string, number>();
  for (const line of lines) if (!skipped.has(line.row)) byDay.set(line.date, (byDay.get(line.date) ?? 0) + line.amountPaise);
  const totals = [...byDay.entries()].sort(([a], [b]) => a.localeCompare(b));
  const shopId = accounts.find((account) => account.id === accountId)?.shopId ?? "";

  const guess = (pattern: RegExp, fallback: number, list: string[]) => {
    const index = list.findIndex((name) => pattern.test(name));
    return index < 0 ? fallback : index;
  };

  return (
    <form action={action} className="stack">
      {state?.error && <p className="notice error" role="alert">{state.error}</p>}
      <input type="hidden" name="payload" value={JSON.stringify(totals.map(([date, amountPaise]) => ({ date, amountPaise })))} />
      <p className="muted">{t.hint}</p>
      <div className="card form-grid two">
        <label className="field">
          <span>{t.account}</span>
          <select name="accountId" value={accountId} onChange={(event) => setAccountId(event.target.value)}>
            {accounts.map((account) => (
              <option key={account.id} value={account.id}>{account.name}</option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>{t.file}</span>
          <input
            type="file"
            accept=".csv,text/csv"
            onChange={async (event) => {
              const file = event.target.files?.[0];
              if (!file) return;
              const parsed = parseCsv(await file.text());
              const top = parsed[findHeaderRow(parsed)] ?? [];
              setRows(parsed);
              setSkipped(new Set());
              setColumns({ date: guess(/date/i, 0, top), amount: guess(/deposit|credit|cr\b/i, Math.min(1, top.length - 1), top), text: guess(/narration|description|remark|particular/i, -1, top) });
            }}
          />
        </label>
        {rows.length > 0 && (
          <>
            {(["date", "amount", "text"] as const).map((key) => (
              <label key={key} className="field">
                <span>{key === "date" ? t.dateColumn : key === "amount" ? t.amountColumn : t.textColumn}</span>
                <select value={columns[key]} onChange={(event) => setColumns({ ...columns, [key]: Number(event.target.value) })}>
                  {key === "text" && <option value={-1}>—</option>}
                  {names.map((name, index) => (
                    <option key={index} value={index}>{name || `#${index + 1}`}</option>
                  ))}
                </select>
              </label>
            ))}
          </>
        )}
      </div>
      {rows.length > 0 && lines.length === 0 && <p className="notice warn">{t.noLines}</p>}
      {lines.length > 0 && (
        <>
          <section className="card list-card">
            <h2>{t.byDay}</h2>
            {totals.map(([date, amount]) => (
              <div key={date} className="list-row">
                <strong>{date}</strong>
                <div className="list-end">
                  <strong>{formatMoney(amount)}</strong>
                  {existing[`${shopId}:${date}`] !== undefined && (
                    <span className="muted">
                      {t.now}: {formatMoney(existing[`${shopId}:${date}`])}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </section>
          <section className="card list-card">
            {lines.map((line) => (
              <label key={line.row} className="list-row import-line">
                <span className="list-main">
                  <strong>{formatMoney(line.amountPaise)}</strong>
                  <span className="muted">
                    {line.date} {line.text}
                  </span>
                </span>
                <input
                  type="checkbox"
                  aria-label={t.use}
                  checked={!skipped.has(line.row)}
                  onChange={() =>
                    setSkipped((current) => {
                      const next = new Set(current);
                      if (next.has(line.row)) next.delete(line.row);
                      else next.add(line.row);
                      return next;
                    })
                  }
                />
              </label>
            ))}
          </section>
          <div className="bottom-action owner">
            <button className="btn block big" disabled={pending || totals.length === 0}>{pending ? "…" : `${t.apply} (${totals.length})`}</button>
          </div>
        </>
      )}
    </form>
  );
}
