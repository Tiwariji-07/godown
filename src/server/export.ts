import { rupees, toCsv, type CsvCell } from "@/lib/csv";
import { fromDbDate } from "@/lib/dates";
import { dictionaries } from "@/lib/i18n";
import { formatBase } from "@/lib/units";
import { getDb } from "./db";
import { stockLevels } from "./stock";

/**
 * Data as CSV files for Excel: for the CA, and as a copy outside the database. Column names are in
 * English. Amounts are in rupees. Nothing is left out: reversed entries stay, with a mark.
 */
export const EXPORTS = ["money", "bills", "closes", "khata", "stock"] as const;
export type ExportName = (typeof EXPORTS)[number];
export const isExportName = (value: string): value is ExportName => (EXPORTS as readonly string[]).includes(value);

const en = dictionaries.en;
const day = (date: Date) => fromDbDate(date);
const time = (date: Date) => date.toISOString();

async function moneyRows(): Promise<CsvCell[][]> {
  const entries = await getDb().moneyEntry.findMany({
    orderBy: [{ date: "asc" }, { createdAt: "asc" }],
    select: {
      date: true,
      amountPaise: true,
      kind: true,
      category: true,
      note: true,
      reversesId: true,
      createdAt: true,
      account: { select: { name: true } },
      shop: { select: { name: true } },
      supplier: { select: { name: true } },
      buyer: { select: { name: true } },
      reversedBy: { select: { id: true } },
      createdBy: { select: { name: true } },
    },
  });
  return [
    ["Date", "Account", "Type", "Expense type", "Supplier or buyer", "Shop", "Amount (Rs)", "Note", "Correction", "Reversed later", "Entered by", "Entered at"],
    ...entries.map((entry) => [
      day(entry.date),
      entry.account.name,
      en.money.kinds[entry.kind],
      entry.kind === "EXPENSE" ? (en.money.categories[entry.category as keyof typeof en.money.categories] ?? entry.category) : "",
      entry.supplier?.name ?? entry.buyer?.name ?? "",
      entry.shop?.name ?? "",
      rupees(entry.amountPaise),
      entry.note,
      entry.reversesId ? "yes" : "",
      entry.reversedBy ? "yes" : "",
      entry.createdBy.name,
      time(entry.createdAt),
    ]),
  ];
}

const BILL_KINDS = { GODOWN: "Godown goods", SHOP_BILL: "Shop bill", OPENING: "Old due" } as const;

async function billRows(): Promise<CsvCell[][]> {
  const bills = await getDb().purchase.findMany({
    orderBy: [{ billDate: "asc" }, { createdAt: "asc" }],
    select: {
      billDate: true,
      kind: true,
      billNumber: true,
      totalPaise: true,
      reversedAt: true,
      note: true,
      supplier: { select: { name: true } },
      shop: { select: { name: true } },
      allocations: { where: { releasedAt: null }, select: { amountPaise: true } },
    },
  });
  return [
    ["Bill date", "Type", "Supplier", "Shop", "Bill number", "Total (Rs)", "Paid (Rs)", "Due (Rs)", "Cancelled", "Note"],
    ...bills.map((bill) => {
      const paid = bill.allocations.reduce((sum, row) => sum + row.amountPaise, 0);
      return [
        day(bill.billDate),
        BILL_KINDS[bill.kind],
        bill.supplier.name,
        bill.shop?.name ?? "",
        bill.billNumber,
        rupees(bill.totalPaise),
        rupees(paid),
        rupees(bill.reversedAt ? 0 : bill.totalPaise - paid),
        bill.reversedAt ? "yes" : "",
        bill.note,
      ];
    }),
  ];
}

async function closeRows(): Promise<CsvCell[][]> {
  const closes = await getDb().dailyClose.findMany({ orderBy: [{ salesDate: "asc" }], select: { salesDate: true, workerCashPaise: true, ownerCashPaise: true, upiPaise: true, shop: { select: { name: true, sortOrder: true } } } });
  closes.sort((a, b) => a.salesDate.getTime() - b.salesDate.getTime() || a.shop.sortOrder - b.shop.sortOrder || a.shop.name.localeCompare(b.shop.name));
  return [
    ["Sales date", "Shop", "Worker cash (Rs)", "Owner cash (Rs)", "Difference (Rs)", "UPI (Rs)"],
    ...closes.map((close) => [
      day(close.salesDate),
      close.shop.name,
      rupees(close.workerCashPaise),
      rupees(close.ownerCashPaise),
      close.workerCashPaise !== null && close.ownerCashPaise !== null ? rupees(close.ownerCashPaise - close.workerCashPaise) : null,
      rupees(close.upiPaise),
    ]),
  ];
}

const KHATA_KINDS = { CREDIT: "Credit given", REPAYMENT: "Paid back", OPENING: "Old due" } as const;

async function khataRows(): Promise<CsvCell[][]> {
  const entries = await getDb().khataEntry.findMany({
    orderBy: [{ salesDate: "asc" }, { createdAt: "asc" }],
    select: { salesDate: true, kind: true, mode: true, amountPaise: true, note: true, reversesId: true, customer: { select: { name: true, phone: true } }, shop: { select: { name: true } }, createdBy: { select: { name: true } } },
  });
  return [
    ["Sales date", "Shop", "Customer", "Phone", "Type", "Paid by", "Amount (Rs)", "Note", "Correction", "Entered by"],
    ...entries.map((entry) => [
      day(entry.salesDate),
      entry.shop.name,
      entry.customer.name,
      entry.customer.phone,
      KHATA_KINDS[entry.kind],
      entry.mode ?? "",
      rupees(entry.amountPaise),
      entry.note,
      entry.reversesId ? "yes" : "",
      entry.createdBy.name,
    ]),
  ];
}

async function stockRows(): Promise<CsvCell[][]> {
  const items = await getDb().item.findMany({ orderBy: [{ rack: "asc" }, { name: "asc" }], select: { id: true, name: true, category: true, rack: true, active: true, avgCost: true, units: { select: { name: true, factor: true } } } });
  const stock = await stockLevels();
  const smallest = (units: { name: string; factor: number }[]) => [...units].sort((a, b) => a.factor - b.factor)[0]?.name ?? "";
  return [
    ["Item", "Category", "Rack", "Stock", "Stock (smallest unit)", "Smallest unit", "Cost of 1 smallest unit (Rs)", "Value (Rs)", "In use"],
    ...items.map((item) => {
      const base = stock.get(item.id) ?? 0;
      return [
        item.name,
        item.category,
        item.rack,
        formatBase(base, item.units),
        base,
        smallest(item.units),
        item.avgCost === null ? null : rupees(item.avgCost),
        item.avgCost === null ? null : rupees(Math.max(0, base) * item.avgCost),
        item.active ? "yes" : "no",
      ];
    }),
  ];
}

const BUILDERS: Record<ExportName, () => Promise<CsvCell[][]>> = { money: moneyRows, bills: billRows, closes: closeRows, khata: khataRows, stock: stockRows };

export async function exportCsv(name: ExportName) {
  return toCsv(await BUILDERS[name]());
}
