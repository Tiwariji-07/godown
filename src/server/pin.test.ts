import { describe, expect, it } from "vitest";
import { hashPin, normalizePhone, pinProblem, verifyPin } from "./pin";

describe("pin", () => {
  it("accepts the right PIN and refuses a wrong one", async () => {
    const stored = await hashPin("4821");
    expect(await verifyPin("4821", stored)).toBe(true);
    expect(await verifyPin("4822", stored)).toBe(false);
    expect(await verifyPin("4821", "broken")).toBe(false);
  });

  it("needs 6 digits for owners and 4 to 6 for workers", () => {
    expect(pinProblem("1234", "WORKER")).toBeNull();
    expect(pinProblem("123", "WORKER")).not.toBeNull();
    expect(pinProblem("1234", "OWNER")).not.toBeNull();
    expect(pinProblem("123456", "OWNER")).toBeNull();
    expect(pinProblem("12a4", "WORKER")).not.toBeNull();
  });

  it("normalizes Indian phone numbers", () => {
    expect(normalizePhone("+91 98765 43210")).toBe("9876543210");
    expect(normalizePhone("98765-43210")).toBe("9876543210");
    expect(normalizePhone("12345")).toBeNull();
  });
});
