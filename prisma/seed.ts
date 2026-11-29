import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import { hashPin, normalizePhone, pinProblem } from "../src/server/pin";

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }) });

const SAMPLE_SHOPS = [
  { name: "Shop 1", kind: "PAAN" as const, sortOrder: 1 },
  { name: "Shop 2", kind: "PAAN" as const, sortOrder: 2 },
  { name: "Shop 3", kind: "PAAN" as const, sortOrder: 3 },
  { name: "Shop 4", kind: "PAAN" as const, sortOrder: 4 },
  { name: "Kirana", code: "K", kind: "KIRANA" as const, sortOrder: 5 },
];

const SAMPLE_ITEMS: { name: string; localNames: string[]; category: string; rack: string; units: [string, number][] }[] = [
  { name: "Vimal pan masala", category: "Pan masala", localNames: ["Vimal"], rack: "A1", units: [["packet", 1], ["strip", 24], ["box", 240]] },
  { name: "Rajnigandha", category: "Pan masala", localNames: ["RG"], rack: "A1", units: [["packet", 1], ["strip", 12], ["box", 120]] },
  { name: "Kamla Pasand", category: "Pan masala", localNames: ["Kamla"], rack: "A2", units: [["packet", 1], ["strip", 24]] },
  { name: "Gold Flake small", category: "Cigarette", localNames: ["GF chhota", "Gold chhota"], rack: "B1", units: [["packet", 1], ["carton", 10]] },
  { name: "Gold Flake king", category: "Cigarette", localNames: ["GF bada"], rack: "B1", units: [["packet", 1], ["carton", 10]] },
  { name: "Classic", category: "Cigarette", localNames: [], rack: "B2", units: [["packet", 1], ["carton", 10]] },
  { name: "Navy Cut", category: "Cigarette", localNames: ["Wills"], rack: "B2", units: [["packet", 1], ["carton", 10]] },
  { name: "Chaini Khaini", category: "Tobacco", localNames: ["Khaini"], rack: "C1", units: [["packet", 1], ["strip", 12]] },
  { name: "Baba 120", category: "Tobacco", localNames: ["Baba"], rack: "C1", units: [["dibbi", 1], ["box", 10]] },
  { name: "Supari", category: "Supari", localNames: [], rack: "C2", units: [["packet", 1], ["ladi", 20]] },
  { name: "Lighter", category: "Other", localNames: [], rack: "D1", units: [["piece", 1], ["box", 25]] },
  { name: "Matchbox", category: "Other", localNames: ["Machis"], rack: "D1", units: [["piece", 1], ["bundle", 10]] },
  { name: "Mint candy", category: "Snacks", localNames: ["Toffee"], rack: "D2", units: [["jar", 1]] },
  { name: "Cold drink 250 ml", category: "Cold drink", localNames: ["Cold drink"], rack: "E1", units: [["bottle", 1], ["crate", 24]] },
];

async function main() {
  const name = process.env.OWNER_NAME?.trim() || "Owner";
  const phone = normalizePhone(process.env.OWNER_PHONE ?? "");
  const pin = process.env.OWNER_PIN ?? "";
  if (!phone) throw new Error("Set OWNER_PHONE to a 10-digit phone number.");
  const problem = pinProblem(pin, "OWNER");
  if (problem) throw new Error(`OWNER_PIN: ${problem}`);

  // The seed does not change the PIN of an owner who is already there.
  await db.user.upsert({ where: { phone }, create: { name, phone, role: "OWNER", pinHash: await hashPin(pin) }, update: {} });
  console.log(`Owner login: ${phone}`);

  if (process.env.SEED_SAMPLE !== "true") return;
  for (const shop of SAMPLE_SHOPS) await db.shop.upsert({ where: { name: shop.name }, create: shop, update: {} });
  if ((await db.item.count()) === 0) {
    for (const [index, item] of SAMPLE_ITEMS.entries()) {
      await db.item.create({ data: { name: item.name, localNames: item.localNames, category: item.category, rack: item.rack, sortOrder: index, units: { create: item.units.map(([unitName, factor]) => ({ name: unitName, factor })) } } });
    }
  }
  console.log(`Sample data: ${SAMPLE_SHOPS.length} shops, ${SAMPLE_ITEMS.length} items.`);
}

main()
  .finally(() => db.$disconnect())
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
