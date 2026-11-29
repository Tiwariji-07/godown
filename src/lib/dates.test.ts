import { describe, expect, it } from "vitest";
import { addDays, deliveryDateFor, isDateString, istToday, salesDateFor } from "./dates";

describe("dates", () => {
  it("uses the India date, not the UTC date", () => {
    // 20:00 UTC on 1 Dec is 01:30 IST on 2 Dec.
    expect(istToday(new Date("2026-12-01T20:00:00Z"))).toBe("2026-12-02");
  });

  it("sends an evening order to the next morning", () => {
    // 22:30 IST on 1 Dec.
    expect(deliveryDateFor(new Date("2026-12-01T17:00:00Z"))).toBe("2026-12-02");
  });

  it("sends an order after midnight but before the cutoff to the same morning", () => {
    // 01:30 IST on 2 Dec.
    expect(deliveryDateFor(new Date("2026-12-01T20:00:00Z"))).toBe("2026-12-02");
  });

  it("sends an order after the cutoff to the next morning", () => {
    // 07:00 IST on 2 Dec.
    expect(deliveryDateFor(new Date("2026-12-02T01:30:00Z"))).toBe("2026-12-03");
  });

  it("moves across months and years", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(salesDateFor("2027-03-01")).toBe("2027-02-28");
  });

  it("accepts only real dates", () => {
    expect(isDateString("2026-12-02")).toBe(true);
    expect(isDateString("2026-02-30")).toBe(false);
    expect(isDateString("2/12/2026")).toBe(false);
  });
});
