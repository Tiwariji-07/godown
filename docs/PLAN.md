# Plan

## The business

- A godown at home holds the stock for four paan shops and one kirana shop: pan masala, tobacco, cigarettes and refreshments.
- The owners buy this stock from wholesalers.
- The stock is loose on racks. It has no barcodes.
- Each night, every shop sends a list of the items it needs and the cash it counted for the day.
- Each morning, the owners take the items from the racks and deliver them to the shops.
- The godown also sells to outside buyers (shops of relatives and friends) at a higher price.
- The kirana shop also buys from many distributors, who deliver and collect payment 2 or 3 days later.
- Money comes in as cash and UPI. Each shop has its own bank account and UPI QR.
- Money goes out as cash and UPI for wholesale bills, rent, wages and other expenses.
- All money is one pool, but the owners want to see the profit of each shop.
- The owners sometimes buy on credit. Customers at the shops also sometimes buy on credit.

About 100 different items are in the godown.

## Users

| User | Can do |
|---|---|
| Owner | Everything |
| Worker | Only their own shop: order, cash count, customer khata. Cannot see other shops or profit. |

Outside buyers do not log in for now. An owner enters their orders.

Login: phone number and a 4-digit PIN.

## Screens

### Worker app

1. **Order for tomorrow.** A grid of item tiles, each with a photo and the local name. The worker taps + and −. The most-ordered items come first. "Copy yesterday's order" fills in the usual items.
2. **Today's cash.** The cash that the worker counted.
3. **Khata.** Customers of the shop, credit given and repayments (cash or UPI).

If a worker cannot use the app on a given night, the worker sends a photo of a paper list. The owner then enters it on the same item grid.

### Owner app

1. **Today.** Which shops sent their order and cash count.
2. **Pick list.** All orders added together and sorted by rack.
3. **Delivery.** What each shop or outside buyer got. It can be different from the order.
4. **Daily close.** For each shop, the owner's cash count next to the worker's count, and the UPI total from the bank app of that shop. The owner's count is the final number.
5. **Purchases.** Wholesale bills for the godown and distributor bills for the kirana shop. Each bill has a photo and an amount paid and an amount due.
6. **Outside buyers.** Buyers, their prices and their orders.
7. **Dues.** What the owners owe each supplier. What customers owe each shop. What outside buyers owe the godown. Old dues first.
8. **Money.** Account balances, expenses and transfers.
9. **Reports.** Profit for each shop, outside sales, item margins and stock.

## Rules

### Stock

- Stock is the sum of all stock movements: purchases add stock, deliveries remove stock, and the weekly count adds an adjustment.
- Once each week, the owners count the stock rack by rack. The app shows the difference between the count and the expected stock.
- Each item has units with conversions, for example 1 box = 10 strips and 1 strip = 12 packets. People enter quantities in the unit they use, and the app converts them.

### Prices

- Each item has a wholesale cost. The app uses the last purchase price.
- Goods to own shops move at wholesale cost.
- Each outside buyer has a margin over cost, for example cost + 8%. A fixed price for one item and one buyer replaces the margin.

### Sales of a shop

```
Shop sales = owner's cash count + UPI total + credit given today − repayments received today
```

A credit sale is a sale with no cash. A repayment is cash with no new sale.

### Profit of a shop

```
Shop profit = shop sales
            − cost of goods delivered to the shop
            − expenses of the shop (rent, wages, electricity)
```

Common expenses (petrol, godown costs) are not for one shop. The report shows them on their own line and subtracts them only from the total profit.

### Outside sales profit

```
Outside profit = selling price − wholesale cost of the goods delivered
```

### Money

- Accounts: cash in hand, and the bank account of each shop.
- Every money entry has a date, an account, an amount, a type, a shop (if there is one) and a category.
- Types: cash sale, UPI sale, expense, supplier payment, transfer, khata repayment, outside buyer payment.
- A transfer moves money between accounts. It is not income and not an expense, so it does not change profit.
- The app stores money in paise as whole numbers, to prevent rounding errors.
- The app never deletes money entries. A user corrects an entry by editing it or by adding a reverse entry.
- The app keeps the history of every edit: the old value, who changed it, and when.

## Data

- **shops:** paan or kirana, linked to a bank account
- **accounts:** cash in hand, bank accounts
- **items:** photo, local names, units and conversions, rack, last cost
- **orders, order_lines:** shop or outside buyer, date, item, quantity, unit
- **deliveries, delivery_lines:** what actually left the godown
- **stock_moves:** purchase, delivery, adjustment
- **stock_counts:** weekly counts
- **suppliers, purchases, purchase_lines:** bill photo, amount, paid, due
- **outside_buyers, buyer_prices:** margin and fixed prices
- **money_entries:** the one ledger for all money
- **daily_close:** shop, date, worker cash, owner cash, UPI total
- **customers, khata_entries:** credit given and repayments
- **audit_log:** every edit

## Tech

- **App:** Next.js PWA. A manifest file makes it installable. A small service worker (`public/sw.js`, no library) stores the app files and the order screen. The order screen keeps unsent orders on the phone when there is no network.
- **Database:** Postgres on Neon, with Prisma.
- **Hosting:** Vercel.
- **Language:** a Hindi/English switch.
- **No AI in version 1.**

## Build order

1. **Orders.** Items, shops, the worker order screen, the owner's order list and the pick list. Test with one shop for one week.
2. **Stock.** Deliveries, stock movements, wholesale purchases and the weekly count.
3. **Money.** Daily close, cash counts, UPI entry, accounts, transfers and expenses.
4. **Credit and outside buyers.** Customer khata, supplier dues, kirana distributor purchases, outside buyers and their prices.
5. **Reports.** Profit for each shop, outside sales and item margins.
6. **Later.** Bank statement import, WhatsApp reminders for dues, and AI reading of bill photos.

## Rollout

1. Photograph the 100 items. Write down the local name, the units and the rack of each item. This takes about one afternoon.
2. Start with one owner and one shop.
3. Keep the paper lists and the account book for 2 weeks at the same time as the app.
4. If the numbers agree, move the other shops to the app.
