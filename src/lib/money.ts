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

/** A price can have paise: "245.50" → 24550. Whole rupees also work. */
export function priceToPaise(value: string): number | null | "invalid" {
  const text = value.trim().replace(/[,₹\s]/g, "");
  if (text === "") return null;
  const match = /^(\d{1,9})(?:\.(\d{1,2}))?$/.exec(text);
  if (!match) return "invalid";
  return Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
}

/** "₹1,234.50" for amounts with paise, "₹1,234" for whole rupees. A negative amount gets a minus sign. */
export function formatMoney(paise: number) {
  const sign = paise < 0 ? "−" : "";
  return `${sign}₹${new Intl.NumberFormat("en-IN", { minimumFractionDigits: paise % 100 === 0 ? 0 : 2, maximumFractionDigits: 2 }).format(Math.abs(paise) / 100)}`;
}
