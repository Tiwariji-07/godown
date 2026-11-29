# Design: credit, outside buyers, reports, and the gaps

This is the design for build steps 4, 5 and 6, and for the gaps in steps 1 to 3.

## A. Kirana distributor bills
- `Purchase.shopId` (nullable). Empty = a godown purchase (lines, stock goes up). Set = a bill for that shop (kirana): a bill amount only, no lines, **no godown stock**.
- In reports, a shop bill is a cost of that shop.

## B. Supplier dues and payments
- New `PaymentAllocation(entryId, purchaseId, amountPaise)`.
- A payment (at purchase time or later) is a `MoneyEntry` of kind `SUPPLIER_PAYMENT` with `supplierId`, and it is allocated to that supplier's open bills, oldest first.
- `Purchase.paidPaise` stays as a cached sum of its allocations, updated in the same transaction.
- Reversing a payment removes its allocations (and lowers `paidPaise`).
- Dues screen: suppliers with an amount due, and the age of the oldest open bill. Supplier page: open bills, "Pay" (amount, account, date).

## C. Customer khata (worker app)
- `Customer(shopId, name, phone)`, `KhataEntry(customerId, shopId, salesDate, amountPaise, kind CREDIT|REPAYMENT, mode CASH|UPI|null, reversesId, createdById)`.
- Sales date = the same rule as the worker's cash (`salesDateFor(deliveryDateFor(now))`).
- Worker: tabs "Order" and "Khata". Khata: customers with balance, search, add customer, "Credit given" and "Payment received" (cash or UPI). Online only (clear error when offline).
- Owner: a dues view for each shop; entries older than 15 days are marked.
- Shop sales = cash (owner count, else worker count) + UPI + credit given − repayments.

## D. Outside buyers
- `Buyer(name, phone, marginBps, active)`, `BuyerPrice(buyerId, itemId, unitId, pricePaise)` (a fixed price replaces the margin).
- `Sale(buyerId, saleDate, totalPaise, paidPaise, note, reversedAt)`, `SaleLine(itemId, unitId, quantity, baseQuantity, unitPricePaise, totalPaise, costPaise)`.
- Saving a sale: stock moves of kind `SALE` (out), and money paid now (`BUYER_PAYMENT`) with allocations to the buyer's open sales.
- Later payments are allocated oldest first, like supplier payments (`SaleAllocation`).
- No packing flow for buyers: the owner enters the sale when the goods leave.

## E. Reports (dashboard)
- Period: this week, this month, last 30 days, or a custom range.
- For each shop: sales, cost of goods delivered, shop bills (kirana), shop expenses, profit. Common expenses on their own line. Outside sales profit. Total profit.
- **Cost of goods = the cost at the time of the move**: `StockMove.costPaise` (cost of 1 base unit) is saved on DELIVERY and SALE moves.
- Stock value = stock × current average cost.
- Trends: daily sales for each shop (chart), late or missing orders, most-ordered items.
- Days with no owner cash count use the worker's count, and the report says how many days are not closed.

## F. Step 6
- **UPI import:** upload a CSV from the bank, select the account, the date column and the credit column. The app adds credits by day and fills the UPI totals on "Close the day" for the shop of that account. Preview first, then "Apply".
- **WhatsApp reminders:** a `wa.me` link with a prefilled message (customer dues, buyer dues). No paid API.
- **AI bill reading:** optional. With the AI Gateway on Vercel, "Read bill" fills the purchase lines from the bill photo. The owner checks the lines before saving. If AI is not set up, the button is hidden.

## G. Gaps in steps 1 to 3
1. **Packing ticks in the database**, so all phones see them: `OrderLine.packedQuantity` (null = not packed). Rows are order lines. Another phone sees the change after a refresh, on focus, or within 15 s.
2. **Gave less or more:** the packed quantity can be changed. "Mark delivered" uses packed quantities and needs every line packed (0 is allowed).
3. **Reverse a purchase or a stock count:** opposite stock moves, `reversedAt`; payments of a reversed purchase are reversed too.
4. **Edit and switch off** accounts and suppliers.
5. **Other income** entry.
6. **Low stock:** `Item.reorderBase`; a "Low stock" filter, a count on Today, and "Add low-stock items" on the purchase form.
7. **Change history** screen from the audit log (More → Change history).
8. **Hindi error messages:** server errors become codes, and the screen shows them from the dictionary.
9. **Average cost:** weighted average on each purchase (old stock at old cost + new stock at new price).
