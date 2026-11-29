"use client";

import { useActionState, useState } from "react";
import { saveCountAction, type FormState } from "@/app/actions";
import { fill, type Dict } from "@/lib/i18n";
import { formatBase } from "@/lib/units";

type Unit = { id: string; name: string; factor: number };
type Item = { id: string; name: string; rack: string; units: Unit[]; expectedBase: number };

/**
 * Stock count, rack by rack. Each item has one field for each unit (largest first), so
 * "2 box 5 packet" is typed as it is seen. Only items with a typed number are counted.
 */
export function CountForm({ t, pickT, items }: { t: Dict["count"]; pickT: Dict["pick"]; items: Item[] }) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState("");

  const countedBase = (item: Item) => {
    const typed = item.units.map((unit) => values[`${item.id}:${unit.id}`] ?? "");
    if (typed.every((value) => value === "")) return null;
    return item.units.reduce((sum, unit, index) => sum + (Number(typed[index]) || 0) * unit.factor, 0);
  };
  const counted = items.map((item) => ({ item, base: countedBase(item) })).filter((entry): entry is { item: Item; base: number } => entry.base !== null);
  const differences = counted.filter((entry) => entry.base !== entry.item.expectedBase).length;

  const [state, action, pending] = useActionState(async (previous: FormState, form: FormData) => {
    if (counted.length === 0) {
      setProblem(t.nothing);
      return previous;
    }
    setProblem("");
    form.set("payload", JSON.stringify(counted.map((entry) => ({ itemId: entry.item.id, countedBase: entry.base }))));
    return saveCountAction(previous, form);
  }, undefined);

  return (
    <form action={action} className="stack">
      {(problem || state?.error) && <p className="notice error" role="alert">{problem || state?.error}</p>}
      <div className="card count-list">
        {items.map((item, index) => {
          const base = countedBase(item);
          const diff = base === null ? 0 : base - item.expectedBase;
          const heading = index === 0 || items[index - 1].rack !== item.rack ? <h2 className="count-rack">{item.rack ? `${pickT.rack} ${item.rack}` : pickT.noRack}</h2> : null;
          return (
            <div key={item.id}>
              {heading}
              <div className={`count-row${base === null ? "" : diff === 0 ? " same" : " differs"}`}>
                <div className="row">
                  <strong>{item.name}</strong>
                  {base !== null && diff !== 0 && <span className="pill bad">{diff > 0 ? "+" : "−"}{formatBase(Math.abs(diff), item.units)}</span>}
                  {base !== null && diff === 0 && <span className="pill good">✓</span>}
                </div>
                <span className="muted">
                  {t.expected}: {formatBase(item.expectedBase, item.units)}
                </span>
                <div className="count-fields">
                  {item.units.map((unit) => (
                    <label key={unit.id} className="count-field">
                      <input
                        inputMode="numeric"
                        pattern="[0-9]*"
                        aria-label={`${item.name} ${unit.name}`}
                        value={values[`${item.id}:${unit.id}`] ?? ""}
                        onChange={(event) => setValues((current) => ({ ...current, [`${item.id}:${unit.id}`]: event.target.value.replace(/\D/g, "") }))}
                      />
                      <span>{unit.name}</span>
                    </label>
                  ))}
                </div>
              </div>
            </div>
          );
        })}
      </div>
      <div className="bottom-action owner">
        <p className="muted center">
          {fill(t.countedItems, { n: counted.length })} · {fill(t.differences, { n: differences })}
        </p>
        <button className="btn block big" disabled={pending || counted.length === 0}>{pending ? "…" : t.save}</button>
      </div>
    </form>
  );
}
