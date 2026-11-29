import type { getDb } from "./db";

export type Tx = Parameters<Parameters<ReturnType<typeof getDb>["$transaction"]>[0]>[0];

/**
 * Transaction locks. They end with the transaction. Always take them in this order:
 * stock first, then a supplier or buyer, then a daily close. One order everywhere means
 * two requests can never wait for each other forever.
 */
const lock = (tx: Tx, key: string) => tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`;

/** One lock for every change of godown stock or item cost. Five shops never need more. */
export const lockStock = (tx: Tx) => lock(tx, "stock");
export const lockSupplier = (tx: Tx, supplierId: string) => lock(tx, `supplier:${supplierId}`);
export const lockBuyer = (tx: Tx, buyerId: string) => lock(tx, `buyer:${buyerId}`);
export const lockClose = (tx: Tx, shopId: string, salesDate: string) => lock(tx, `close:${shopId}:${salesDate}`);
export const lockOrderDay = (tx: Tx, forDate: string) => lock(tx, `order-day:${forDate}`);
