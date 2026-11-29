import { describe, expect, it } from "vitest";
import { formatBase, formatParts, parseUnits, unitsToText } from "./units";

describe("parseUnits", () => {
  it("reads units and sorts them from small to large", () => {
    expect(parseUnits("Box=120, packet = 1, strip=12")).toEqual({ units: [{ name: "packet", factor: 1 }, { name: "strip", factor: 12 }, { name: "box", factor: 120 }] });
  });

  it("needs exactly one base unit", () => {
    expect(parseUnits("strip=12, box=120")).toHaveProperty("error");
    expect(parseUnits("packet=1, piece=1")).toHaveProperty("error");
  });

  it("refuses bad parts and repeated names", () => {
    expect(parseUnits("packet")).toHaveProperty("error");
    expect(parseUnits("packet=1, box=0")).toHaveProperty("error");
    expect(parseUnits("packet=1, Packet=1")).toHaveProperty("error");
    expect(parseUnits("  ")).toHaveProperty("error");
  });

  it("writes units back as text", () => {
    expect(unitsToText([{ name: "box", factor: 120 }, { name: "packet", factor: 1 }])).toBe("packet=1, box=120");
  });
});

describe("formatParts", () => {
  it("puts the largest unit first and drops zero quantities", () => {
    expect(formatParts([{ unitName: "strip", factor: 12, quantity: 3 }, { unitName: "box", factor: 120, quantity: 2 }, { unitName: "packet", factor: 1, quantity: 0 }])).toBe("2 box · 3 strip");
  });
});

describe("formatBase", () => {
  const units = [{ name: "packet", factor: 1 }, { name: "strip", factor: 12 }, { name: "box", factor: 120 }];
  it("uses the largest units first", () => {
    expect(formatBase(263, units)).toBe("2 box · 1 strip · 11 packet");
    expect(formatBase(120, units)).toBe("1 box");
  });
  it("shows zero and negative stock", () => {
    expect(formatBase(0, units)).toBe("0 packet");
    expect(formatBase(-13, units)).toBe("−1 strip · 1 packet");
  });
});
