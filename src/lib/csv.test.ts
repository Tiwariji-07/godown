import { describe, expect, it } from "vitest";
import { creditLines, findHeaderRow, parseBankAmount, parseBankDate, parseCsv, rupees, toCsv } from "./csv";

describe("bank statement CSV", () => {
  const text = 'Account statement\r\nDate,Narration,Withdrawal,Deposit\r\n29/11/2026,"UPI/raj, 123",,"1,250.50"\r\n29/11/2026,UPI/meena,,300\r\n30-Nov-26,NEFT to supplier,5000,\r\n';

  it("splits rows and keeps commas inside quotes", () => {
    const rows = parseCsv(text);
    expect(rows[2]).toEqual(["29/11/2026", "UPI/raj, 123", "", "1,250.50"]);
    expect(rows).toHaveLength(5);
  });

  it("finds the header row and the credit lines", () => {
    const rows = parseCsv(text);
    expect(findHeaderRow(rows)).toBe(1);
    const lines = creditLines(rows, 0, 3, 1);
    expect(lines.map((line) => [line.date, line.amountPaise])).toEqual([
      ["2026-11-29", 125050],
      ["2026-11-29", 30000],
    ]);
  });

  it("reads the date formats of Indian banks, day first", () => {
    expect(parseBankDate("29/11/2026")).toBe("2026-11-29");
    expect(parseBankDate("01-12-26")).toBe("2026-12-01");
    expect(parseBankDate("29 Nov 2026")).toBe("2026-11-29");
    expect(parseBankDate("30-Nov-26")).toBe("2026-11-30");
    expect(parseBankDate("2026-11-29 14:05")).toBe("2026-11-29");
    expect(parseBankDate("31/02/2026")).toBeNull();
  });

  it("reads amounts and ignores empty or zero", () => {
    expect(parseBankAmount("₹ 1,250.50 Cr")).toBe(125050);
    expect(parseBankAmount("")).toBeNull();
    expect(parseBankAmount("0.00")).toBeNull();
  });
});

describe("toCsv", () => {
  it("quotes commas and quotes, keeps numbers, and stops formulas", () => {
    const text = toCsv([
      ["Name", "Amount"],
      ['Ram, "Kirana"', 12.5],
      ["=SUM(A1)", -3],
      [null, 0],
    ]);
    expect(text).toBe('﻿Name,Amount\r\n"Ram, ""Kirana""",12.5\r\n\'=SUM(A1),-3\r\n,0\r\n');
  });

  it("turns paise into rupees", () => {
    expect(rupees(12345)).toBe(123.45);
    expect(rupees(-50)).toBe(-0.5);
    expect(rupees(null)).toBeNull();
  });
});
