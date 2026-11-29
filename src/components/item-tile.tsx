"use client";

import { memo } from "react";
import type { Dict } from "@/lib/i18n";
import { formatParts } from "@/lib/units";
import type { EditorItem } from "@/server/orders";

/** A soft background colour for each category, the same on every phone. */
function categoryTint(category: string) {
  let hash = 0;
  for (const letter of category) hash = (hash * 31 + letter.charCodeAt(0)) % 360;
  return category ? `oklch(90% 0.06 ${hash})` : undefined;
}

const vibrate = () => {
  try {
    navigator.vibrate?.(8);
  } catch {
    // Not all phones allow it.
  }
};

type Props = {
  item: EditorItem;
  /** Quantities of this item, one number for each unit in `item.units` order, joined with ",". A string, so memo can compare it. */
  quantities: string;
  unitId: string;
  locked: boolean;
  t: Dict["order"];
  onQuantity: (itemId: string, unitId: string, quantity: number) => void;
  onUnit: (itemId: string, unitId: string) => void;
};

/**
 * One item on the order screen. It is memoized: a tap on one tile re-renders only that tile,
 * because every other tile gets the same props.
 */
export const ItemTile = memo(function ItemTile({ item, quantities, unitId, locked, t, onQuantity, onUnit }: Props) {
  const counts = quantities.split(",").map(Number);
  const unitIndex = Math.max(0, item.units.findIndex((unit) => unit.id === unitId));
  const unit = item.units[unitIndex];
  const quantity = counts[unitIndex] ?? 0;
  const summary = formatParts(item.units.map((each, index) => ({ unitName: each.name, factor: each.factor, quantity: counts[index] ?? 0 })));
  const add = () => {
    onQuantity(item.id, unit.id, quantity + 1);
    vibrate();
  };

  return (
    <div className={`tile${summary ? " on" : ""}`}>
      <button className="photo" disabled={locked} aria-label={`${t.add} 1 ${unit?.name ?? ""} ${item.name}`} onClick={add}>
        {item.photoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- small photos from our own API, already resized.
          <img src={item.photoUrl} alt="" loading="lazy" decoding="async" />
        ) : (
          <span className="initials" style={{ background: categoryTint(item.category) }}>
            {item.name.slice(0, 2).toUpperCase()}
          </span>
        )}
      </button>
      {summary && <span className="badge" aria-hidden="true">{quantity > 0 ? quantity : "✓"}</span>}
      <div className="name">
        {item.name}
        <span className="alias">{item.localNames.join(", ") || " "}</span>
      </div>
      {item.units.length > 1 && (
        <div className="units" role="group">
          {item.units.map((each) => (
            <button key={each.id} aria-pressed={each.id === unit.id} onClick={() => onUnit(item.id, each.id)}>
              {each.name}
            </button>
          ))}
        </div>
      )}
      <div className="stepper">
        <button className="minus" aria-label={`− ${item.name}`} disabled={locked || quantity === 0} onClick={() => onQuantity(item.id, unit.id, quantity - 1)}>−</button>
        <input
          inputMode="numeric"
          pattern="[0-9]*"
          aria-label={`${item.name} ${unit?.name ?? ""}`}
          value={quantity || ""}
          placeholder="0"
          disabled={locked}
          onChange={(event) => onQuantity(item.id, unit.id, Number(event.target.value.replace(/\D/g, "")) || 0)}
        />
        <button aria-label={`+ ${item.name}`} disabled={locked} onClick={add}>+</button>
      </div>
      <div className="summary">{summary || (item.units.length === 1 ? item.units[0].name : " ")}</div>
    </div>
  );
});
