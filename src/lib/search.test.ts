import { describe, expect, it } from "vitest";
import { matchScore } from "./search";
import { shopCode } from "./shops";

describe("matchScore", () => {
  it("finds a name that contains the text, with any case and spaces", () => {
    expect(matchScore("gold fl", ["Gold Flake small"])).toBe(2);
    expect(matchScore("chhota", ["Gold Flake small", "GF chhota"])).toBe(2);
  });

  it("finds short forms whose letters come in order", () => {
    expect(matchScore("vml", ["Vimal pan masala"])).toBe(1);
  });

  it("finds Hindi names", () => {
    expect(matchScore("विमल", ["Vimal pan masala", "विमल"])).toBe(2);
  });

  it("does not match unrelated items, and an empty search matches all", () => {
    expect(matchScore("xyz", ["Vimal pan masala"])).toBe(0);
    expect(matchScore("v", ["Classic"])).toBe(0);
    expect(matchScore("  ", ["Classic"])).toBe(2);
  });
});

describe("shopCode", () => {
  it("uses the saved code first", () => {
    expect(shopCode("Shop 1", " s1a ")).toBe("S1A");
  });

  it("makes a code from the name", () => {
    expect(shopCode("Shop 1")).toBe("S1");
    expect(shopCode("Kirana")).toBe("K");
    expect(shopCode("Gupta Paan Corner")).toBe("GPC");
  });
});
