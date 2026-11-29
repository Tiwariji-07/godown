import { formatParts, type QuantityPart } from "./units";

export type PickLine = {
  shopId: string;
  shopName: string;
  shopCode: string;
  shopSort: number;
  itemId: string;
  itemName: string;
  rack: string;
  unitName: string;
  factor: number;
  quantity: number;
};

export type PickItem = { itemId: string; itemName: string; rack: string; total: string; shops: { shopName: string; shopCode: string; quantity: string }[] };
export type PickRack = { rack: string; items: PickItem[] };
export type PackShop = { shopId: string; shopName: string; items: { itemId: string; itemName: string; rack: string; quantity: string }[] };

function addPart(parts: QuantityPart[], line: PickLine) {
  const existing = parts.find((part) => part.unitName === line.unitName);
  if (existing) existing.quantity += line.quantity;
  else parts.push({ unitName: line.unitName, factor: line.factor, quantity: line.quantity });
}

const byText = (a: string, b: string) => a.localeCompare(b, "en", { numeric: true, sensitivity: "base" });

/**
 * Adds all orders of one day together.
 * Quantities stay in the units that the shops ordered, because people pick boxes and strips, not converted numbers.
 */
export function buildPickList(lines: PickLine[]): { racks: PickRack[]; shops: PackShop[] } {
  const items = new Map<string, { itemName: string; rack: string; total: QuantityPart[]; shops: Map<string, { shopName: string; shopCode: string; shopSort: number; parts: QuantityPart[] }> }>();
  const shops = new Map<string, { shopName: string; shopSort: number; items: Map<string, { itemName: string; rack: string; parts: QuantityPart[] }> }>();

  for (const line of lines) {
    if (line.quantity <= 0) continue;
    const item = items.get(line.itemId) ?? { itemName: line.itemName, rack: line.rack, total: [], shops: new Map() };
    items.set(line.itemId, item);
    addPart(item.total, line);
    const itemShop = item.shops.get(line.shopId) ?? { shopName: line.shopName, shopCode: line.shopCode, shopSort: line.shopSort, parts: [] };
    item.shops.set(line.shopId, itemShop);
    addPart(itemShop.parts, line);

    const shop = shops.get(line.shopId) ?? { shopName: line.shopName, shopSort: line.shopSort, items: new Map() };
    shops.set(line.shopId, shop);
    const shopItem = shop.items.get(line.itemId) ?? { itemName: line.itemName, rack: line.rack, parts: [] };
    shop.items.set(line.itemId, shopItem);
    addPart(shopItem.parts, line);
  }

  const rackMap = new Map<string, PickItem[]>();
  for (const [itemId, item] of items) {
    const list = rackMap.get(item.rack) ?? [];
    rackMap.set(item.rack, list);
    list.push({
      itemId,
      itemName: item.itemName,
      rack: item.rack,
      total: formatParts(item.total),
      shops: [...item.shops.values()].sort((a, b) => a.shopSort - b.shopSort || byText(a.shopName, b.shopName)).map((shop) => ({ shopName: shop.shopName, shopCode: shop.shopCode, quantity: formatParts(shop.parts) })),
    });
  }

  const racks = [...rackMap.entries()]
    // Items with no rack come last.
    .sort(([a], [b]) => (a === "" ? 1 : 0) - (b === "" ? 1 : 0) || byText(a, b))
    .map(([rack, list]) => ({ rack, items: list.sort((a, b) => byText(a.itemName, b.itemName)) }));

  const packShops = [...shops.entries()]
    .sort(([, a], [, b]) => a.shopSort - b.shopSort || byText(a.shopName, b.shopName))
    .map(([shopId, shop]) => ({
      shopId,
      shopName: shop.shopName,
      items: [...shop.items.entries()].sort(([, a], [, b]) => byText(a.rack, b.rack) || byText(a.itemName, b.itemName)).map(([itemId, item]) => ({ itemId, itemName: item.itemName, rack: item.rack, quantity: formatParts(item.parts) })),
    }));

  return { racks, shops: packShops };
}
