/**
 * Shares payments out to open bills, oldest bill first. Pure, so it can be tested without a database.
 *
 * - `payments`: each with the amount still free (not yet on a bill).
 * - `bills`: each with the amount still due, oldest first.
 * Returns the new allocations. A payment that is larger than all dues keeps its rest as credit.
 */
export function allocateOldestFirst(payments: { id: string; free: number }[], bills: { id: string; due: number }[]) {
  const result: { paymentId: string; billId: string; amount: number }[] = [];
  const open = bills.map((bill) => ({ ...bill }));
  for (const payment of payments) {
    let free = payment.free;
    for (const bill of open) {
      if (free <= 0) break;
      if (bill.due <= 0) continue;
      const amount = Math.min(free, bill.due);
      result.push({ paymentId: payment.id, billId: bill.id, amount });
      bill.due -= amount;
      free -= amount;
    }
  }
  return result;
}

/** New weighted average cost of one base unit after buying more. Old stock below 0 counts as 0. */
export function weightedAverage(oldStock: number, oldAvg: number | null, addedBase: number, addedCost: number) {
  const stock = Math.max(0, oldStock);
  if (addedBase <= 0) return oldAvg;
  if (oldAvg === null || stock === 0) return addedCost / addedBase;
  return (stock * oldAvg + addedCost) / (stock + addedBase);
}

/** Value in paise of `base` units at `avg` paise each, rounded. Null when the cost is not known. */
export const valueOf = (base: number, avg: number | null) => (avg === null ? null : Math.round(base * avg));
