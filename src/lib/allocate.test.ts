import { describe, expect, it } from "vitest";
import { allocateOldestFirst, valueOf, weightedAverage } from "./allocate";

describe("allocateOldestFirst", () => {
  it("pays the oldest bill first and keeps the rest as credit", () => {
    expect(allocateOldestFirst([{ id: "p", free: 700 }], [{ id: "a", due: 500 }, { id: "b", due: 100 }])).toEqual([
      { paymentId: "p", billId: "a", amount: 500 },
      { paymentId: "p", billId: "b", amount: 100 },
    ]);
  });

  it("uses several payments and skips bills that are paid", () => {
    expect(allocateOldestFirst([{ id: "p1", free: 100 }, { id: "p2", free: 300 }], [{ id: "a", due: 0 }, { id: "b", due: 250 }, { id: "c", due: 400 }])).toEqual([
      { paymentId: "p1", billId: "b", amount: 100 },
      { paymentId: "p2", billId: "b", amount: 150 },
      { paymentId: "p2", billId: "c", amount: 150 },
    ]);
  });

  it("does nothing with no free money", () => {
    expect(allocateOldestFirst([{ id: "p", free: 0 }], [{ id: "a", due: 10 }])).toEqual([]);
  });
});

describe("weightedAverage", () => {
  it("mixes old and new stock by quantity", () => {
    // 100 packets at ₹5 and 300 packets for ₹1,800 (₹6 each) → ₹5.75.
    expect(weightedAverage(100, 500, 300, 180000)).toBeCloseTo(575);
  });

  it("uses the new price when there is no old stock or no old cost", () => {
    expect(weightedAverage(0, 500, 10, 700)).toBe(70);
    expect(weightedAverage(-20, 500, 10, 700)).toBe(70);
    expect(weightedAverage(50, null, 10, 700)).toBe(70);
  });

  it("keeps precision for small packets and rounds only the value", () => {
    const avg = weightedAverage(0, null, 240, 100000)!; // ₹1,000 for 240 packets
    expect(avg).toBeCloseTo(416.6667, 3);
    expect(valueOf(-7, avg)).toBe(-2917);
    expect(valueOf(5, null)).toBeNull();
  });
});
