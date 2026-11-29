/** Money is stored in paise as whole numbers. People type whole rupees. */
export function rupeesToPaise(value: string): number | null | "invalid" {
  const text = value.trim().replace(/,/g, "");
  if (text === "") return null;
  if (!/^\d{1,9}$/.test(text)) return "invalid";
  return Number(text) * 100;
}

export function formatRupees(paise: number) {
  return `₹${new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(paise / 100)}`;
}
