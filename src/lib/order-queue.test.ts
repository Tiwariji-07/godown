import { beforeEach, describe, expect, it } from "vitest";
import { readJson, resetMemoryForTests, writeJson } from "./local-store";
import { enqueue, flush, isQueued, queueKey } from "./order-queue";
import type { OrderInput } from "@/server/orders";

const order = (forDate: string, quantity = 1): OrderInput => ({ shopId: "s1", forDate, note: "", cashRupees: 100, lines: [{ itemId: "i1", unitId: "u1", quantity }] });
const reply = (status: number, body: unknown = {}) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

describe("order queue", () => {
  beforeEach(() => resetMemoryForTests());

  it("keeps the order when the network fails", async () => {
    enqueue(order("2026-12-02"));
    const result = await flush("s1", async () => {
      throw new TypeError("Failed to fetch");
    });
    expect(result[0].outcome).toBe("offline");
    expect(isQueued("s1", "2026-12-02")).toBe(true);
  });

  it("keeps the order when the server has an error, so it is sent again later", async () => {
    enqueue(order("2026-12-02"));
    const result = await flush("s1", async () => reply(500));
    expect(result[0].outcome).toBe("retry");
    expect(isQueued("s1", "2026-12-02")).toBe(true);
  });

  it("removes the order only after the server confirms it", async () => {
    enqueue(order("2026-12-02"));
    const result = await flush("s1", async () => reply(200, { sentAt: "2026-12-01T17:00:00Z" }));
    expect(result[0]).toMatchObject({ outcome: "sent", sentAt: "2026-12-01T17:00:00Z" });
    expect(isQueued("s1", "2026-12-02")).toBe(false);
  });

  it("keeps a newer version that the worker saved while the older one was on the way", async () => {
    enqueue(order("2026-12-02", 1));
    const result = await flush("s1", async () => {
      enqueue(order("2026-12-02", 5));
      return reply(200, { sentAt: "x" });
    });
    expect(result[0].outcome).toBe("sent");
    expect(readJson<{ input: OrderInput }>(queueKey("s1", "2026-12-02"))?.input.lines[0].quantity).toBe(5);
  });

  it("sends every queued date, not only today's", async () => {
    enqueue(order("2026-12-01"));
    enqueue(order("2026-12-02"));
    const sent: string[] = [];
    await flush("s1", async (_url, init) => {
      sent.push((JSON.parse(String(init?.body)) as OrderInput).forDate);
      return reply(200, { sentAt: "x" });
    });
    expect(sent).toEqual(["2026-12-01", "2026-12-02"]);
  });

  it("runs one send at a time", async () => {
    enqueue(order("2026-12-02"));
    let active = 0;
    let most = 0;
    const slow = async () => {
      active += 1;
      most = Math.max(most, active);
      await new Promise((resolve) => setTimeout(resolve, 10));
      active -= 1;
      return reply(500);
    };
    await Promise.all([flush("s1", slow), flush("s1", slow), flush("s1", slow)]);
    expect(most).toBe(1);
  });

  it("drops an order that packing has locked, and reports it", async () => {
    enqueue(order("2026-12-02"));
    const result = await flush("s1", async () => reply(409));
    expect(result[0].outcome).toBe("locked");
    expect(isQueued("s1", "2026-12-02")).toBe(false);
  });

  it("does not touch other shops", async () => {
    writeJson(queueKey("s2", "2026-12-02"), { input: order("2026-12-02"), version: 1 });
    const result = await flush("s1", async () => reply(200));
    expect(result).toEqual([]);
    expect(readJson(queueKey("s2", "2026-12-02"))).not.toBeNull();
  });
});
