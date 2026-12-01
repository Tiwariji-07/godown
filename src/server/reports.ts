import { addDays, fromDbDate, toDbDate } from "@/lib/dates";
import { formatBase } from "@/lib/units";
import { getDb } from "./db";
import { signedAmount } from "./khata";
import { stockLevels } from "./stock";

/**
 * The report for a period. Shop profit here is an estimate: "sales less supplies and expenses".
 * Goods count as a cost when they are delivered to the shop, not when the shop sells them, so a
 * big delivery makes one week look worse and the next week look better.
 */
export type ShopReport = {
  shopId: string;
  name: string;
  cashPaise: number;
  upiPaise: number;
  creditGivenPaise: number;
  repaymentsPaise: number;
  salesPaise: number;
  goodsPaise: number;
  billsPaise: number;
  expensesPaise: number;
  profitPaise: number;
  /** Days with a worker count but no owner count (the worker count is used). */
  daysNotClosed: number;
  /** Delivered lines with no known cost (left out of goods). */
  unknownCostLines: number;
  ordersSent: number;
  ordersLate: number;
};

/**
 * The worker's cash count next to the owner's count, for each shop. Difference = owner − worker,
 * so a minus number is cash that was short. Only days with both counts are compared.
 */
export type CashCheck = {
  shopId: string;
  name: string;
  daysCompared: number;
  shortPaise: number;
  overPaise: number;
  /** Days with a difference, newest first. */
  days: { day: string; workerPaise: number; ownerPaise: number; differencePaise: number }[];
};

export function cashCheck(shops: { id: string; name: string }[], closes: { shopId: string; salesDate: Date; workerCashPaise: number | null; ownerCashPaise: number | null }[]): CashCheck[] {
  return shops
    .map((shop) => {
      const compared = closes.flatMap((close) =>
        close.shopId === shop.id && close.workerCashPaise !== null && close.ownerCashPaise !== null
          ? [{ day: fromDbDate(close.salesDate), workerPaise: close.workerCashPaise, ownerPaise: close.ownerCashPaise, differencePaise: close.ownerCashPaise - close.workerCashPaise }]
          : [],
      );
      const days = compared
        .filter((row) => row.differencePaise !== 0)
        .sort((a, b) => b.day.localeCompare(a.day));
      return {
        shopId: shop.id,
        name: shop.name,
        daysCompared: compared.length,
        shortPaise: -days.filter((row) => row.differencePaise < 0).reduce((sum, row) => sum + row.differencePaise, 0),
        overPaise: days.filter((row) => row.differencePaise > 0).reduce((sum, row) => sum + row.differencePaise, 0),
        days,
      };
    })
    .filter((row) => row.daysCompared > 0);
}

export async function buildReport(from: string, to: string) {
  const db = getDb();
  const range = { gte: toDbDate(from), lte: toDbDate(to) };
  const [shops, closes, khata, deliveries, bills, money, sales, items, orders, orderLines] = await Promise.all([
    db.shop.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true, active: true } }),
    db.dailyClose.findMany({ where: { salesDate: range } }),
    db.khataEntry.findMany({ where: { salesDate: range, kind: { in: ["CREDIT", "REPAYMENT"] } }, select: { shopId: true, kind: true, amountPaise: true, reversesId: true, salesDate: true } }),
    db.stockMove.findMany({ where: { kind: "DELIVERY", order: { forDate: range } }, select: { costTotalPaise: true, order: { select: { shopId: true } } } }),
    db.purchase.findMany({ where: { kind: "SHOP_BILL", reversedAt: null, billDate: range }, select: { shopId: true, totalPaise: true } }),
    db.moneyEntry.findMany({ where: { date: range, kind: { in: ["EXPENSE", "OTHER"] } }, select: { kind: true, shopId: true, amountPaise: true, category: true } }),
    db.sale.findMany({ where: { kind: "SALE", reversedAt: null, saleDate: range }, select: { totalPaise: true, stockMoves: { where: { reversesId: null }, select: { costTotalPaise: true } } } }),
    db.item.findMany({ where: { active: true }, select: { id: true, name: true, avgCost: true, units: { select: { name: true, factor: true } } } }),
    db.order.findMany({ where: { forDate: range }, select: { shopId: true, forDate: true, sentAt: true } }),
    db.orderLine.groupBy({ by: ["itemId"], where: { order: { forDate: range } }, _sum: { baseQuantity: true }, orderBy: { _sum: { baseQuantity: "desc" } }, take: 10 }),
  ]);

  const shopRows: ShopReport[] = shops
    .map((shop) => {
      const mine = closes.filter((close) => close.shopId === shop.id);
      const cashPaise = mine.reduce((sum, close) => sum + (close.ownerCashPaise ?? close.workerCashPaise ?? 0), 0);
      const upiPaise = mine.reduce((sum, close) => sum + (close.upiPaise ?? 0), 0);
      const myKhata = khata.filter((entry) => entry.shopId === shop.id);
      const creditGivenPaise = myKhata.filter((entry) => entry.kind === "CREDIT").reduce((sum, entry) => sum + signedAmount(entry), 0);
      const repaymentsPaise = -myKhata.filter((entry) => entry.kind === "REPAYMENT").reduce((sum, entry) => sum + signedAmount(entry), 0);
      const myDeliveries = deliveries.filter((move) => move.order?.shopId === shop.id);
      const goodsPaise = -myDeliveries.reduce((sum, move) => sum + (move.costTotalPaise ?? 0), 0);
      const billsPaise = bills.filter((bill) => bill.shopId === shop.id).reduce((sum, bill) => sum + bill.totalPaise, 0);
      const expensesPaise = -money.filter((entry) => entry.kind === "EXPENSE" && entry.shopId === shop.id).reduce((sum, entry) => sum + entry.amountPaise, 0);
      // Repayments are already inside cash and UPI; credit given is a sale with no money yet.
      const salesPaise = cashPaise + upiPaise + creditGivenPaise - repaymentsPaise;
      const myOrders = orders.filter((order) => order.shopId === shop.id);
      return {
        shopId: shop.id,
        name: shop.name,
        cashPaise,
        upiPaise,
        creditGivenPaise,
        repaymentsPaise,
        salesPaise,
        goodsPaise,
        billsPaise,
        expensesPaise,
        profitPaise: salesPaise - goodsPaise - billsPaise - expensesPaise,
        daysNotClosed: mine.filter((close) => close.ownerCashPaise === null && close.workerCashPaise !== null).length,
        unknownCostLines: myDeliveries.filter((move) => move.costTotalPaise === null).length,
        ordersSent: myOrders.length,
        // Late: sent after 11:30 PM India time on the evening before delivery, or later.
        ordersLate: myOrders.filter((order) => order.sentAt.getTime() > toDbDate(fromDbDate(order.forDate)).getTime() - 30 * 60_000 - 5.5 * 3_600_000).length,
        active: shop.active,
      };
    })
    // A shop that is switched off now still shows when it has money or goods in the period.
    // Other income has no row here: it counts once, in the total.
    .filter(({ active, ...row }) => active || closes.some((close) => close.shopId === row.shopId) || row.creditGivenPaise || row.repaymentsPaise || row.goodsPaise || row.billsPaise || row.expensesPaise || row.ordersSent)
    .map(({ active: _active, ...row }) => row);

  const commonExpensesPaise = -money.filter((entry) => entry.kind === "EXPENSE" && !entry.shopId).reduce((sum, entry) => sum + entry.amountPaise, 0);
  const otherIncomePaise = money.filter((entry) => entry.kind === "OTHER").reduce((sum, entry) => sum + entry.amountPaise, 0);
  const outsideSalesPaise = sales.reduce((sum, sale) => sum + sale.totalPaise, 0);
  const outsideCostPaise = -sales.reduce((sum, sale) => sum + sale.stockMoves.reduce((total, move) => total + (move.costTotalPaise ?? 0), 0), 0);
  const outsideProfitPaise = outsideSalesPaise - outsideCostPaise;
  // Sold lines with no known cost: their cost is left out, so the profit is too high.
  const outsideUnknownCostLines = sales.reduce((sum, sale) => sum + sale.stockMoves.filter((move) => move.costTotalPaise === null).length, 0);
  const totalProfitPaise = shopRows.reduce((sum, row) => sum + row.profitPaise, 0) + outsideProfitPaise + otherIncomePaise - commonExpensesPaise;

  const expenseByCategory = new Map<string, number>();
  for (const entry of money.filter((each) => each.kind === "EXPENSE")) expenseByCategory.set(entry.category, (expenseByCategory.get(entry.category) ?? 0) - entry.amountPaise);

  const stock = await stockLevels(items.map((item) => item.id));
  const stockValuePaise = items.reduce((sum, item) => sum + (item.avgCost === null ? 0 : Math.max(0, stock.get(item.id) ?? 0) * item.avgCost), 0);
  const itemsWithoutCost = items.filter((item) => item.avgCost === null && (stock.get(item.id) ?? 0) > 0).length;

  // Daily sales for each shop, for the chart (at most 62 days).
  const days: string[] = [];
  for (let day = from; day <= to && days.length < 62; day = addDays(day, 1)) days.push(day);
  const daily = days.map((day) => ({
    day,
    shops: shopRows.map((row) => {
      const close = closes.find((each) => each.shopId === row.shopId && fromDbDate(each.salesDate) === day);
      const money = close ? (close.ownerCashPaise ?? close.workerCashPaise ?? 0) + (close.upiPaise ?? 0) : 0;
      // Credit given adds to the sales; a repayment is already in cash or UPI, so it comes off.
      const credit = khata.filter((entry) => entry.shopId === row.shopId && fromDbDate(entry.salesDate) === day).reduce((sum, entry) => sum + signedAmount(entry), 0);
      // A stacked bar cannot go below zero, so a day with more cancelled credit than sales draws as 0. The table keeps the real number.
      return Math.max(0, money + credit);
    }),
  }));

  const itemById = new Map(items.map((item) => [item.id, item]));
  const topItems = orderLines
    .map((row) => {
      const item = itemById.get(row.itemId);
      return item ? { name: item.name, quantity: formatBase(row._sum.baseQuantity ?? 0, item.units) } : null;
    })
    .filter((row): row is { name: string; quantity: string } => row !== null);

  return {
    from,
    to,
    shops: shopRows,
    commonExpensesPaise,
    otherIncomePaise,
    outsideSalesPaise,
    outsideCostPaise,
    outsideProfitPaise,
    outsideUnknownCostLines,
    totalProfitPaise,
    expenseByCategory: [...expenseByCategory.entries()].filter(([, amount]) => amount !== 0).sort((a, b) => b[1] - a[1]),
    cashCheck: cashCheck(shops, closes),
    stockValuePaise: Math.round(stockValuePaise),
    itemsWithoutCost,
    daily,
    days: days.length,
    topItems,
  };
}

export type Report = Awaited<ReturnType<typeof buildReport>>;
