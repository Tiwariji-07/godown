import { describe, expect, it } from "vitest";
import { parseCsv } from "@/lib/csv";
import { fixture } from "@/test/fixtures";
import { exportCsv } from "./export";
import { addAccount, addExpense, editAccount, saveClose } from "./money";
import { buildReport } from "./reports";

describe("a shop's own cash account", () => {
  it("gets the shop's cash from the day close; other shops still use Cash in hand", async () => {
    const f = await fixture();
    const other = await f.db.shop.create({ data: { name: `Other ${f.tag}`, active: false } });
    await addAccount({ name: `Kirana cash ${f.tag}`, kind: "CASH", shopId: f.shop.id });
    const own = await f.db.account.findUniqueOrThrow({ where: { name: `Kirana cash ${f.tag}` } });
    expect(own.shopId).toBe(f.shop.id);

    await saveClose(f.user, { shopId: f.shop.id, salesDate: "2026-11-20", ownerCashPaise: 150000, upiPaise: null });
    await saveClose(f.user, { shopId: other.id, salesDate: "2026-11-20", ownerCashPaise: 90000, upiPaise: null });
    const cashEntry = (shopId: string) => f.db.moneyEntry.findFirstOrThrow({ where: { shopId, kind: "CASH_SALE" } });
    expect((await cashEntry(f.shop.id)).accountId).toBe(own.id);
    expect((await cashEntry(other.id)).accountId).toBe(f.cash.id);

    // A changed count changes the same entry, in the same account.
    await saveClose(f.user, { shopId: f.shop.id, salesDate: "2026-11-20", ownerCashPaise: 140000, upiPaise: null });
    const entries = await f.db.moneyEntry.findMany({ where: { shopId: f.shop.id, kind: "CASH_SALE" } });
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ accountId: own.id, amountPaise: 140000 });

    // Switched off: the cash goes to Cash in hand again.
    await editAccount({ id: own.id, name: own.name, shopId: f.shop.id, active: false });
    await saveClose(f.user, { shopId: f.shop.id, salesDate: "2026-11-21", ownerCashPaise: 1000, upiPaise: null });
    const later = await f.db.moneyEntry.findFirstOrThrow({ where: { shopId: f.shop.id, kind: "CASH_SALE", date: new Date("2026-11-21T00:00:00Z") } });
    expect(later.accountId).toBe(f.cash.id);
  });

  it("never links Cash in hand to a shop", async () => {
    const f = await fixture();
    await editAccount({ id: f.cash.id, name: f.cash.name, shopId: f.shop.id, active: true });
    expect((await f.db.account.findUniqueOrThrow({ where: { id: f.cash.id } })).shopId).toBeNull();
  });
});

describe("cash count check", () => {
  it("shows short and extra days, and leaves out days with one count", async () => {
    const f = await fixture();
    const day = (date: string, worker: number | null, owner: number | null) =>
      f.db.dailyClose.create({ data: { shopId: f.shop.id, salesDate: new Date(`${date}T00:00:00Z`), workerCashPaise: worker, ownerCashPaise: owner } });
    await day("2026-10-01", 100000, 95000);
    await day("2026-10-02", 100000, 100000);
    await day("2026-10-03", 50000, 52000);
    await day("2026-10-04", 70000, null);
    const report = await buildReport("2026-10-01", "2026-10-31");
    const row = report.cashCheck.find((each) => each.shopId === f.shop.id);
    expect(row).toMatchObject({ daysCompared: 3, shortPaise: 5000, overPaise: 2000 });
    expect(row?.days.map((each) => [each.day, each.differencePaise])).toEqual([
      ["2026-10-03", 2000],
      ["2026-10-01", -5000],
    ]);
  });
});

describe("CSV export", () => {
  it("writes money entries with rupee amounts and closes with the difference", async () => {
    const f = await fixture();
    await addExpense(f.user, { requestId: f.id(), date: "2026-09-05", accountId: f.cash.id, amountPaise: 12345, category: "RENT", shopId: f.shop.id, note: `=cmd ${f.tag}` });
    await f.db.dailyClose.create({ data: { shopId: f.shop.id, salesDate: new Date("2026-09-05T00:00:00Z"), workerCashPaise: 100000, ownerCashPaise: 99950, upiPaise: 2000 } });

    const money = parseCsv((await exportCsv("money")).replace(/^﻿/, ""));
    expect(money[0][0]).toBe("Date");
    const expense = money.find((row) => row[7] === `'=cmd ${f.tag}`);
    expect(expense).toEqual(["2026-09-05", f.cash.name, "Expense", "Rent", "", f.shop.name, "-123.45", `'=cmd ${f.tag}`, "", "", f.user.name, expect.any(String)]);

    const closes = parseCsv((await exportCsv("closes")).replace(/^﻿/, ""));
    expect(closes.find((row) => row[1] === f.shop.name)).toEqual(["2026-09-05", f.shop.name, "1000", "999.5", "-0.5", "20"]);

    const stock = await exportCsv("stock");
    expect(stock).toContain(f.item.name);
  });
});
