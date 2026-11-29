import { describe, expect, it } from "vitest";
import { fixture } from "@/test/fixtures";
import { buildReport } from "./reports";
import { addCustomer, addKhataEntry, customerBalances, reverseKhataEntry } from "./khata";
import { paidOf } from "./ledger";
import { paySupplier, reverseEntry, saveClose } from "./money";
import { saveOrder } from "./orders";
import { reverseSale, saveSale } from "./sales";
import { deliverOrder, reversePurchase, savePurchase, setPacked, stockLevels, undoDelivery } from "./stock";

const level = async (itemId: string) => (await stockLevels([itemId])).get(itemId) ?? 0;

describe("supplier dues", () => {
  it("pays the oldest bill first, keeps extra as credit, and reopens bills when a payment is reversed", async () => {
    const f = await fixture();
    const bill = (total: number, date: string) => savePurchase(f.user, { kind: "SHOP_BILL", supplierName: f.supplierName, billDate: date, billNumber: "", note: "", requestId: f.id(), allowDuplicate: false, shopId: f.shop.id, amountPaise: total, paidPaise: 0, accountId: null, lines: [] });
    const first = await bill(100000, "2026-11-01");
    const second = await bill(50000, "2026-11-05");
    const supplier = await f.db.supplier.findUniqueOrThrow({ where: { name: f.supplierName } });
    await paySupplier(f.user, { requestId: f.id(), partyId: supplier.id, accountId: f.cash.id, amountPaise: 120000, date: "2026-11-10", note: "" });
    const paid = async (id: string) => paidOf(await f.db.paymentAllocation.findMany({ where: { purchaseId: id } }));
    expect(await paid(first.id)).toBe(100000);
    expect(await paid(second.id)).toBe(20000);

    const payment = await f.db.moneyEntry.findFirstOrThrow({ where: { supplierId: supplier.id, kind: "SUPPLIER_PAYMENT" } });
    await reverseEntry(f.user, payment.id);
    expect(await paid(first.id)).toBe(0);
    expect(await paid(second.id)).toBe(0);
  });

  it("two payments at the same time never pay more than the bills", async () => {
    const f = await fixture();
    const bill = await savePurchase(f.user, { kind: "SHOP_BILL", supplierName: f.supplierName, billDate: "2026-11-01", billNumber: "", note: "", requestId: f.id(), allowDuplicate: false, shopId: f.shop.id, amountPaise: 100000, paidPaise: 0, accountId: null, lines: [] });
    const supplier = await f.db.supplier.findUniqueOrThrow({ where: { name: f.supplierName } });
    await Promise.all([1, 2, 3].map(() => paySupplier(f.user, { requestId: f.id(), partyId: supplier.id, accountId: f.cash.id, amountPaise: 60000, date: "2026-11-02", note: "" })));
    const allocations = await f.db.paymentAllocation.findMany({ where: { purchaseId: bill.id } });
    expect(paidOf(allocations)).toBe(100000);
  });

  it("saves a bill once for one request ID and warns about a repeated bill number", async () => {
    const f = await fixture();
    const input = { kind: "SHOP_BILL" as const, supplierName: f.supplierName, billDate: "2026-11-01", billNumber: "A-17", note: "", requestId: f.id(), allowDuplicate: false, shopId: f.shop.id, amountPaise: 5000, paidPaise: 0, accountId: null, lines: [] };
    await savePurchase(f.user, input);
    await savePurchase(f.user, input);
    expect(await f.db.purchase.count({ where: { supplier: { name: f.supplierName } } })).toBe(1);
    await expect(savePurchase(f.user, { ...input, requestId: f.id() })).rejects.toMatchObject({ code: "duplicateBill" });
  });
});

describe("stock and cost", () => {
  it("uses the weighted average cost and puts it back when the purchase is cancelled", async () => {
    const f = await fixture();
    const buy = (quantity: number, price: number) => savePurchase(f.user, { kind: "GODOWN", supplierName: f.supplierName, billDate: "2026-11-01", billNumber: "", note: "", requestId: f.id(), allowDuplicate: false, shopId: null, amountPaise: 0, paidPaise: 0, accountId: null, lines: [{ itemId: f.item.id, unitId: f.box.id, quantity, unitPricePaise: price }] });
    await buy(1, 1000); // 10 packets at ₹1
    const second = await buy(1, 3000); // 10 packets at ₹3
    expect((await f.db.item.findUniqueOrThrow({ where: { id: f.item.id } })).avgCost).toBeCloseTo(200);
    await reversePurchase(f.user, second.id);
    expect((await f.db.item.findUniqueOrThrow({ where: { id: f.item.id } })).avgCost).toBeCloseTo(100);
    expect(await level(f.item.id)).toBe(10);
  });

  it("refuses to cancel a purchase after later stock moves of its items", async () => {
    const f = await fixture();
    const first = await savePurchase(f.user, { kind: "GODOWN", supplierName: f.supplierName, billDate: "2026-11-01", billNumber: "", note: "", requestId: f.id(), allowDuplicate: false, shopId: null, amountPaise: 0, paidPaise: 0, accountId: null, lines: [{ itemId: f.item.id, unitId: f.box.id, quantity: 1, unitPricePaise: 1000 }] });
    await savePurchase(f.user, { kind: "GODOWN", supplierName: f.supplierName, billDate: "2026-11-02", billNumber: "", note: "", requestId: f.id(), allowDuplicate: false, shopId: null, amountPaise: 0, paidPaise: 0, accountId: null, lines: [{ itemId: f.item.id, unitId: f.box.id, quantity: 1, unitPricePaise: 1000 }] });
    await expect(reversePurchase(f.user, first.id)).rejects.toMatchObject({ code: "laterActivity" });
  });

  it("refuses to cancel a purchase after a delivery, and to undo a delivery after a later purchase", async () => {
    const f = await fixture();
    const bill = (price: number, date: string) => savePurchase(f.user, { kind: "GODOWN", supplierName: f.supplierName, billDate: date, billNumber: "", note: "", requestId: f.id(), allowDuplicate: false, shopId: null, amountPaise: 0, paidPaise: 0, accountId: null, lines: [{ itemId: f.item.id, unitId: f.packet.id, quantity: 10, unitPricePaise: price }] });
    const first = await bill(100, "2026-11-01");
    await saveOrder(f.user, { shopId: f.shop.id, forDate: "2026-12-11", note: "", cashRupees: null, lines: [{ itemId: f.item.id, unitId: f.packet.id, quantity: 5 }] });
    const order = await f.db.order.findFirstOrThrow({ where: { shopId: f.shop.id }, include: { lines: true } });
    await setPacked(order.lines[0].id, 5, 0);
    await deliverOrder(f.user, order.id);
    // The delivery move has no purchase link; it must still block the cancel.
    await expect(reversePurchase(f.user, first.id)).rejects.toMatchObject({ code: "laterActivity" });
    await bill(300, "2026-11-02");
    await expect(undoDelivery(f.user, order.id)).rejects.toMatchObject({ code: "laterActivity" });
  });
});

describe("packing and delivery", () => {
  it("keeps packing when the order is saved again, refuses old versions, and delivers the packed quantity at cost", async () => {
    const f = await fixture();
    await savePurchase(f.user, { kind: "GODOWN", supplierName: f.supplierName, billDate: "2026-11-01", billNumber: "", note: "", requestId: f.id(), allowDuplicate: false, shopId: null, amountPaise: 0, paidPaise: 0, accountId: null, lines: [{ itemId: f.item.id, unitId: f.box.id, quantity: 5, unitPricePaise: 1000 }] });
    const orderInput = { shopId: f.shop.id, forDate: "2026-12-10", note: "", cashRupees: null, lines: [{ itemId: f.item.id, unitId: f.box.id, quantity: 3 }, { itemId: f.item.id, unitId: f.packet.id, quantity: 4 }] };
    await saveOrder(f.user, orderInput);
    const order = await f.db.order.findFirstOrThrow({ where: { shopId: f.shop.id }, include: { lines: true } });
    const boxLine = order.lines.find((line) => line.unitId === f.box.id)!;
    const packetLine = order.lines.find((line) => line.unitId === f.packet.id)!;

    await setPacked(boxLine.id, 2, 0); // gave 2 box in place of 3
    await expect(setPacked(boxLine.id, 3, 0)).rejects.toMatchObject({ code: "staleChange" });
    await saveOrder(f.user, { ...orderInput, note: "again" });
    expect((await f.db.orderLine.findUniqueOrThrow({ where: { id: boxLine.id } })).packedQuantity).toBe(2);

    await expect(deliverOrder(f.user, order.id)).rejects.toMatchObject({ code: "notAllPacked" });
    await setPacked(packetLine.id, 4, 0);
    await Promise.all([deliverOrder(f.user, order.id), deliverOrder(f.user, order.id)]);
    expect(await level(f.item.id)).toBe(50 - 24);
    const moves = await f.db.stockMove.findMany({ where: { orderId: order.id } });
    expect(moves.reduce((sum, move) => sum + (move.costTotalPaise ?? 0), 0)).toBe(-2400);

    await expect(saveOrder(f.user, orderInput)).rejects.toMatchObject({ code: "delivered" });
    await undoDelivery(f.user, order.id);
    expect(await level(f.item.id)).toBe(50);
  });
});

describe("outside sales", () => {
  it("takes goods out at cost, keeps the price as sold, and gives them back when cancelled", async () => {
    const f = await fixture();
    await savePurchase(f.user, { kind: "GODOWN", supplierName: f.supplierName, billDate: "2026-11-01", billNumber: "", note: "", requestId: f.id(), allowDuplicate: false, shopId: null, amountPaise: 0, paidPaise: 0, accountId: null, lines: [{ itemId: f.item.id, unitId: f.box.id, quantity: 2, unitPricePaise: 1000 }] });
    const buyer = await f.db.buyer.create({ data: { name: `Buyer ${f.tag}`, marginBps: 1000 } });
    const sale = await saveSale(f.user, { requestId: f.id(), buyerId: buyer.id, saleDate: "2026-11-03", note: "", paidPaise: 500, accountId: f.cash.id, lines: [{ itemId: f.item.id, unitId: f.box.id, quantity: 1, unitPricePaise: 1100 }] });
    expect(await level(f.item.id)).toBe(10);
    const allocation = await f.db.saleAllocation.findMany({ where: { saleId: sale.id } });
    expect(paidOf(allocation)).toBe(500);
    await reverseSale(f.user, sale.id);
    expect(await level(f.item.id)).toBe(20);
    expect(paidOf(await f.db.saleAllocation.findMany({ where: { saleId: sale.id } }))).toBe(0);
  });
});

describe("shop sales with khata", () => {
  it("counts credit given as a sale and does not count a repayment two times", async () => {
    const f = await fixture();
    // Cash counted ₹100 includes a ₹20 repayment; ₹30 new credit was given. Sales = 100 + 30 − 20 = 110.
    await saveClose(f.user, { shopId: f.shop.id, salesDate: "2026-11-20", ownerCashPaise: 10000, upiPaise: null });
    const customer = await addCustomer(f.user, { shopId: f.shop.id, name: "Raju", phone: "" });
    const at = new Date("2026-11-20T15:00:00Z");
    await addKhataEntry(f.user, { requestId: f.id(), customerId: customer.id, kind: "CREDIT", amountPaise: 3000, mode: null, note: "" }, at);
    await addKhataEntry(f.user, { requestId: f.id(), customerId: customer.id, kind: "REPAYMENT", amountPaise: 2000, mode: "CASH", note: "" }, at);
    const report = await buildReport("2026-11-20", "2026-11-20");
    expect(report.shops.find((row) => row.shopId === f.shop.id)?.salesPaise).toBe(11000);
  });

  it("keeps an old credit overdue when a newer credit is cancelled", async () => {
    const f = await fixture();
    const customer = await addCustomer(f.user, { shopId: f.shop.id, name: `Customer ${f.tag}`, phone: "" });
    const add = (amountPaise: number, now: Date) => addKhataEntry(f.user, { requestId: f.id(), customerId: customer.id, kind: "CREDIT", amountPaise, mode: null, note: "" }, now);
    await add(10000, new Date("2026-11-01T10:00:00Z"));
    await add(10000, new Date("2026-11-20T10:00:00Z"));
    const second = await f.db.khataEntry.findFirstOrThrow({ where: { customerId: customer.id }, orderBy: { createdAt: "desc" } });
    await reverseKhataEntry(f.user, second.id, new Date("2026-11-21T10:00:00Z"));
    const row = (await customerBalances(f.shop.id)).find((each) => each.id === customer.id)!;
    expect(row.balancePaise).toBe(10000);
    expect(row.oldestOpen?.toISOString().slice(0, 10)).toBe("2026-11-01");
  });

  it("a UPI-only save keeps the cash count and uses the named bank account", async () => {
    const f = await fixture();
    const [a, b] = await Promise.all([
      f.db.account.create({ data: { name: `Bank A ${f.tag}`, kind: "BANK", shopId: f.shop.id } }),
      f.db.account.create({ data: { name: `Bank B ${f.tag}`, kind: "BANK", shopId: f.shop.id } }),
    ]);
    await saveClose(f.user, { shopId: f.shop.id, salesDate: "2026-11-05", ownerCashPaise: 50000, upiPaise: 1000, bankAccountId: a.id });
    await saveClose(f.user, { shopId: f.shop.id, salesDate: "2026-11-05", upiPaise: 2000, bankAccountId: b.id });
    const close = await f.db.dailyClose.findUniqueOrThrow({ where: { shopId_salesDate: { shopId: f.shop.id, salesDate: new Date("2026-11-05T00:00:00Z") } } });
    expect(close.ownerCashPaise).toBe(50000);
    const upi = await f.db.moneyEntry.findFirstOrThrow({ where: { closeId: close.id, kind: "UPI_SALE" } });
    expect(upi.accountId).toBe(b.id);
    expect(upi.amountPaise).toBe(2000);
  });

  it("two saves of the same close at the same time make one cash entry", async () => {
    const f = await fixture();
    await Promise.all([1, 2, 3].map((n) => saveClose(f.user, { shopId: f.shop.id, salesDate: "2026-11-21", ownerCashPaise: 1000 * n, upiPaise: null })));
    const close = await f.db.dailyClose.findFirstOrThrow({ where: { shopId: f.shop.id } });
    expect(await f.db.moneyEntry.count({ where: { closeId: close.id, kind: "CASH_SALE" } })).toBe(1);
  });
});
