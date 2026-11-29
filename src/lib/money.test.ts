import { describe, expect, it } from "vitest";
import { formatMoney, formatRupees, priceToPaise, rupeesToPaise } from "./money";

describe("money", () => {
  it("reads whole rupees as paise", () => {
    expect(rupeesToPaise("4,250")).toBe(425000);
    expect(rupeesToPaise(" 0 ")).toBe(0);
    expect(rupeesToPaise("")).toBeNull();
  });

  it("refuses decimals, signs and text", () => {
    expect(rupeesToPaise("42.50")).toBe("invalid");
    expect(rupeesToPaise("-5")).toBe("invalid");
    expect(rupeesToPaise("abc")).toBe("invalid");
  });

  it("formats with Indian grouping", () => {
    expect(formatRupees(12345600)).toBe("₹1,23,456");
  });
});

describe("prices", () => {
  it("reads rupees with up to 2 paise digits", () => {
    expect(priceToPaise("245.50")).toBe(24550);
    expect(priceToPaise("245.5")).toBe(24550);
    expect(priceToPaise("₹1,200")).toBe(120000);
    expect(priceToPaise("")).toBeNull();
    expect(priceToPaise("1.234")).toBe("invalid");
    expect(priceToPaise("-4")).toBe("invalid");
  });

  it("formats money with paise only when there are paise", () => {
    expect(formatMoney(24550)).toBe("₹245.50");
    expect(formatMoney(120000)).toBe("₹1,200");
    expect(formatMoney(-5000)).toBe("−₹50");
  });
});
