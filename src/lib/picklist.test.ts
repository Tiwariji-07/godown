import { describe, expect, it } from "vitest";
import { buildPickList, type PickLine } from "./picklist";

const line = (shop: string, sort: number, item: string, rack: string, unitName: string, factor: number, quantity: number): PickLine => ({
  shopId: shop, shopName: shop, shopCode: shop.replace("Shop ", "S"), shopSort: sort, itemId: item, itemName: item, rack, unitName, factor, quantity,
});

describe("buildPickList", () => {
  const lines = [
    line("Shop 2", 2, "Vimal", "A1", "box", 120, 1),
    line("Shop 1", 1, "Vimal", "A1", "box", 120, 2),
    line("Shop 1", 1, "Vimal", "A1", "strip", 12, 3),
    line("Shop 1", 1, "Classic", "B2", "packet", 1, 10),
    line("Shop 2", 2, "Lighter", "", "piece", 1, 5),
    line("Shop 2", 2, "Zero", "A1", "packet", 1, 0),
  ];

  it("adds quantities of the same unit and keeps different units apart", () => {
    const { racks } = buildPickList(lines);
    const vimal = racks[0].items[0];
    expect(vimal.total).toBe("3 box · 3 strip");
    expect(vimal.shops).toEqual([{ shopName: "Shop 1", shopCode: "S1", quantity: "2 box · 3 strip" }, { shopName: "Shop 2", shopCode: "S2", quantity: "1 box" }]);
  });

  it("sorts racks by name, puts items with no rack last, and drops zero lines", () => {
    const { racks } = buildPickList(lines);
    expect(racks.map((rack) => rack.rack)).toEqual(["A1", "B2", ""]);
    expect(racks[0].items.map((item) => item.itemName)).toEqual(["Vimal"]);
  });

  it("makes a packing list for each shop in shop order", () => {
    const { shops } = buildPickList(lines);
    expect(shops.map((shop) => shop.shopName)).toEqual(["Shop 1", "Shop 2"]);
    expect(shops[0].items).toEqual([
      { itemId: "Vimal", itemName: "Vimal", rack: "A1", quantity: "2 box · 3 strip" },
      { itemId: "Classic", itemName: "Classic", rack: "B2", quantity: "10 packet" },
    ]);
  });
});
