/** All business dates are India dates, written as "YYYY-MM-DD". */
const IST_OFFSET_MS = 330 * 60 * 1000;

/** Orders sent before this India hour are for the same morning. Later orders are for the next morning. */
export const ORDER_CUTOFF_HOUR = 6;

const shifted = (now: Date) => new Date(now.getTime() + IST_OFFSET_MS);

export const istToday = (now = new Date()) => shifted(now).toISOString().slice(0, 10);

export function addDays(date: string, days: number) {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

/** The morning on which an order sent at `now` is delivered. */
export function deliveryDateFor(now = new Date()) {
  const today = istToday(now);
  return shifted(now).getUTCHours() < ORDER_CUTOFF_HOUR ? today : addDays(today, 1);
}

/** The cash sent with an order is the sales of the day before delivery. */
export const salesDateFor = (deliveryDate: string) => addDays(deliveryDate, -1);

export function isDateString(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  return new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
}

export const toDbDate = (date: string) => new Date(`${date}T00:00:00Z`);
export const fromDbDate = (value: Date) => value.toISOString().slice(0, 10);

export function formatDay(date: string, lang: "en" | "hi") {
  return new Intl.DateTimeFormat(lang === "hi" ? "hi-IN" : "en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(toDbDate(date));
}

export function formatTime(value: Date, lang: "en" | "hi") {
  return new Intl.DateTimeFormat(lang === "hi" ? "hi-IN" : "en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }).format(value);
}

export function formatWeekday(date: string, lang: "en" | "hi") {
  return new Intl.DateTimeFormat(lang === "hi" ? "hi-IN" : "en-IN", { weekday: "long", timeZone: "UTC" }).format(toDbDate(date));
}
