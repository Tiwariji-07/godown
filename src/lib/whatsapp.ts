import { fill } from "./i18n";
import { formatMoney } from "./money";

/** A WhatsApp link with the reminder text filled in. No paid service: the phone opens WhatsApp. */
export function reminderLink(phone: string, template: string, values: { name: string; shop: string; amountPaise: number }) {
  const digits = phone.replace(/\D/g, "");
  const number = digits.length === 10 ? `91${digits}` : digits;
  const text = fill(template, { name: values.name, shop: values.shop, amount: formatMoney(values.amountPaise) });
  return `https://wa.me/${number}?text=${encodeURIComponent(text)}`;
}
