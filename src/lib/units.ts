export type UnitSpec = { name: string; factor: number };

/**
 * Reads units written as "packet=1, strip=12, box=120".
 * The base unit has factor 1. Each other unit holds `factor` base units.
 */
export function parseUnits(text: string): { units: UnitSpec[] } | { error: string } {
  const parts = text.split(",").map((part) => part.trim()).filter(Boolean);
  if (parts.length === 0) return { error: "Write at least one unit, for example: packet=1" };
  const units: UnitSpec[] = [];
  for (const part of parts) {
    const match = /^(.+?)\s*=\s*(\d+)$/.exec(part);
    if (!match) return { error: `Write each unit as name=number. This part is wrong: "${part}"` };
    const name = match[1].trim().toLowerCase();
    const factor = Number(match[2]);
    if (!Number.isSafeInteger(factor) || factor < 1) return { error: `The number for "${name}" must be 1 or more.` };
    if (units.some((unit) => unit.name === name)) return { error: `The unit "${name}" is there two times.` };
    units.push({ name, factor });
  }
  if (units.filter((unit) => unit.factor === 1).length !== 1) return { error: "Exactly one unit must have the number 1. This is the smallest unit." };
  return { units: units.sort((a, b) => a.factor - b.factor) };
}

export const unitsToText = (units: UnitSpec[]) => [...units].sort((a, b) => a.factor - b.factor).map((unit) => `${unit.name}=${unit.factor}`).join(", ");

export type QuantityPart = { unitName: string; factor: number; quantity: number };

/** "2 box · 3 strip", largest unit first. */
export function formatParts(parts: QuantityPart[]) {
  return [...parts].filter((part) => part.quantity > 0).sort((a, b) => b.factor - a.factor).map((part) => `${part.quantity} ${part.unitName}`).join(" · ");
}

/**
 * Writes a stock in base units with the largest units first: 263 packets with box=240 and
 * strip=12 is "1 box · 1 strip · 11 packet". A negative stock gets a minus sign.
 */
export function formatBase(base: number, units: { name: string; factor: number }[]) {
  if (base === 0) return `0 ${[...units].sort((a, b) => a.factor - b.factor)[0]?.name ?? ""}`.trim();
  let rest = Math.abs(base);
  const parts: QuantityPart[] = [];
  for (const unit of [...units].sort((a, b) => b.factor - a.factor)) {
    const quantity = Math.floor(rest / unit.factor);
    if (quantity > 0) parts.push({ unitName: unit.name, factor: unit.factor, quantity });
    rest -= quantity * unit.factor;
  }
  return `${base < 0 ? "−" : ""}${formatParts(parts)}`;
}
