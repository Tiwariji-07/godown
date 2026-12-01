/**
 * Reads a bank statement CSV for the UPI import. Banks use different columns, so the person
 * selects the date column and the credit column; the app only reads and adds.
 */

/** Splits CSV text into rows. Handles quotes, commas in quotes, and Windows line ends. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"') quoted = true;
    else if (char === ",") {
      row.push(cell.trim());
      cell = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[index + 1] === "\n") index += 1;
      row.push(cell.trim());
      if (row.some((value) => value !== "")) rows.push(row);
      row = [];
      cell = "";
    } else cell += char;
  }
  row.push(cell.trim());
  if (row.some((value) => value !== "")) rows.push(row);
  return rows;
}

const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

/** Reads Indian bank dates: 29/11/2026, 29-11-2026, 29 Nov 2026, 29-Nov-26, 2026-11-29. Day first. */
export function parseBankDate(value: string): string | null {
  const text = value.trim().split(/\s+\d{1,2}:\d{2}/)[0];
  let day: number, month: number, year: number;
  let match = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text);
  if (match) [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  else if ((match = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/.exec(text))) [day, month, year] = [Number(match[1]), Number(match[2]), Number(match[3])];
  else if ((match = /^(\d{1,2})[\s-]([A-Za-z]{3})[A-Za-z]*[\s-,]+(\d{2,4})$/.exec(text)) && MONTHS[match[2].toLowerCase()]) [day, month, year] = [Number(match[1]), MONTHS[match[2].toLowerCase()], Number(match[3])];
  else return null;
  if (year < 100) year += 2000;
  const iso = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  const check = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(check.getTime()) && check.toISOString().slice(0, 10) === iso ? iso : null;
}

/** Reads an amount like "1,250.50", "₹ 1250", "1250.00 Cr". Empty or zero is null. */
export function parseBankAmount(value: string): number | null {
  const text = value.replace(/[₹,\s]|cr|dr|inr/gi, "");
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return null;
  const paise = Math.round(Number(text) * 100);
  return paise > 0 ? paise : null;
}

/** The first row whose cells look like column names (more text than numbers). */
export function findHeaderRow(rows: string[][]) {
  const index = rows.findIndex((row) => row.length >= 2 && row.filter((cell) => /[A-Za-z]/.test(cell)).length >= Math.ceil(row.length / 2));
  return index < 0 ? 0 : index;
}

export type StatementLine = { row: number; date: string; amountPaise: number; text: string };

/** The credit lines of a statement, from the selected columns. Rows that cannot be read are skipped. */
export function creditLines(rows: string[][], dateColumn: number, amountColumn: number, textColumn: number | null): StatementLine[] {
  const lines: StatementLine[] = [];
  rows.forEach((row, index) => {
    const date = parseBankDate(row[dateColumn] ?? "");
    const amountPaise = parseBankAmount(row[amountColumn] ?? "");
    if (date && amountPaise) lines.push({ row: index, date, amountPaise, text: textColumn === null ? "" : (row[textColumn] ?? "") });
  });
  return lines;
}

export type CsvCell = string | number | null;

/**
 * Makes CSV text for Excel. Numbers stay numbers. A text cell that starts with = + - or @ gets a
 * ' in front, so Excel shows it as text and does not run it as a formula. The BOM makes Excel
 * read Hindi names correctly.
 */
export function toCsv(rows: CsvCell[][]): string {
  const cell = (value: CsvCell) => {
    if (value === null) return "";
    if (typeof value === "number") return String(value);
    const text = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
    return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  return `﻿${rows.map((row) => row.map(cell).join(",")).join("\r\n")}\r\n`;
}

/** Paise as rupees with 2 decimals, as a number that Excel can add. */
export const rupees = (paise: number | null) => (paise === null ? null : Math.round(paise) / 100);
