import { describe, expect, it } from "vitest";
import { formatRupees, rupeesToPaise } from "./money";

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
