import { randomUUID } from "node:crypto";
import { getDb } from "@/server/db";
import { ensureCashAccount } from "@/server/money";
import type { CurrentUser } from "@/server/session";

/** A fresh owner, shop, item and supplier for one test, with names that cannot clash with other data. */
export async function fixture() {
  const db = getDb();
  const tag = randomUUID().slice(0, 8);
  const owner = await db.user.create({ data: { name: `Owner ${tag}`, phone: `8${String(Math.floor(Math.random() * 1e9)).padStart(9, "0")}`, role: "OWNER", pinHash: "x" } });
  const user: CurrentUser = { id: owner.id, name: owner.name, phone: owner.phone, role: "OWNER", shopId: null, shopName: null };
  // Switched off, so test shops do not show on the Today screen of a local database.
  const shop = await db.shop.create({ data: { name: `Shop ${tag}`, active: false } });
  const item = await db.item.create({ data: { name: `Item ${tag}`, units: { create: [{ name: "packet", factor: 1 }, { name: "box", factor: 10 }] } }, include: { units: true } });
  const packet = item.units.find((unit) => unit.name === "packet")!;
  const box = item.units.find((unit) => unit.name === "box")!;
  const cash = await ensureCashAccount();
  return { db, tag, user, shop, item, packet, box, cash, supplierName: `Supplier ${tag}`, id: () => randomUUID() };
}
