import type { OrderInput } from "@/server/orders";
import { keysWithPrefix, readJson, writeJson } from "./local-store";

/**
 * Orders wait here until the server confirms them.
 *
 * Rules:
 * - An order goes into the queue BEFORE the phone sends it, so a closed app or a lost network loses nothing.
 * - An order leaves the queue only when the server answers for that exact version.
 *   If the worker changed the order while it was on the way, the newer version stays and goes next.
 * - A server error (5xx) or no network keeps the order for the next try.
 * - Only one send runs at a time. Every queued date of the shop is sent, not only today's.
 */

const PREFIX = "godown:queue:";
export const queueKey = (shopId: string, forDate: string) => `${PREFIX}${shopId}:${forDate}`;

type Entry = { input: OrderInput; version: number };

export type SendOutcome =
  | { key: string; outcome: "sent"; sentAt: string; input: OrderInput }
  | { key: string; outcome: "locked" }
  | { key: string; outcome: "rejected"; message: string }
  | { key: string; outcome: "retry" }
  | { key: string; outcome: "offline" }
  | { key: string; outcome: "login" };

let version = 0;

/** Puts the order in the queue. Returns false when the phone could not keep it (it then lives only in memory). */
export function enqueue(input: OrderInput) {
  version = Math.max(version + 1, Date.now());
  return writeJson(queueKey(input.shopId, input.forDate), { input, version } satisfies Entry);
}

export const isQueued = (shopId: string, forDate: string) => readJson<Entry>(queueKey(shopId, forDate)) !== null;

function removeIfSame(key: string, sentVersion: number) {
  if (readJson<Entry>(key)?.version === sentVersion) writeJson(key, null);
}

let running: Promise<SendOutcome[]> | null = null;

async function sendAll(shopId: string, fetcher: typeof fetch): Promise<SendOutcome[]> {
  const outcomes: SendOutcome[] = [];
  for (const key of keysWithPrefix(`${PREFIX}${shopId}:`)) {
    const entry = readJson<Entry>(key);
    if (!entry) continue;
    let response: Response;
    try {
      response = await fetcher("/api/orders", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(entry.input) });
    } catch {
      outcomes.push({ key, outcome: "offline" });
      break;
    }
    if (response.status === 401) {
      outcomes.push({ key, outcome: "login" });
      break;
    }
    if (response.ok) {
      const body = (await response.json().catch(() => ({}))) as { sentAt?: string };
      removeIfSame(key, entry.version);
      outcomes.push({ key, outcome: "sent", sentAt: body.sentAt ?? new Date().toISOString(), input: entry.input });
    } else if (response.status === 409) {
      removeIfSame(key, entry.version);
      outcomes.push({ key, outcome: "locked" });
    } else if (response.status >= 500) {
      outcomes.push({ key, outcome: "retry" });
    } else {
      // The server will never accept this version (bad date, item removed). Keep it out of the queue.
      const body = (await response.json().catch(() => ({}))) as { message?: string };
      removeIfSame(key, entry.version);
      outcomes.push({ key, outcome: "rejected", message: body.message ?? "" });
    }
  }
  return outcomes;
}

/**
 * Sends every queued order of the shop. A call while a send runs waits for it, then sends again,
 * so a change made during the first send is not lost.
 */
export function flush(shopId: string, fetcher: typeof fetch = (...args) => fetch(...args)): Promise<SendOutcome[]> {
  const previous = running;
  const next = (async () => {
    if (previous) await previous.catch(() => undefined);
    return sendAll(shopId, fetcher);
  })();
  running = next;
  next.finally(() => {
    if (running === next) running = null;
  });
  return next;
}
