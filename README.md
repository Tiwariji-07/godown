# godown

An app to run a central godown that supplies four paan shops, one kirana shop and some outside buyers.

The app replaces the paper order lists and the account book. Read the full plan in [docs/PLAN.md](docs/PLAN.md).

## What works now (build steps 1 to 6)

**After the first release**
- **A shop's own cash:** a cash account can belong to one shop (for example, the kirana cash that one person keeps). "Close the day" puts that shop's cash in it, and expenses and bills for that shop select it first. Other shops still use "Cash in hand".
- **Download for Excel** (More): CSV files of money entries, bills and dues, daily cash and UPI, customer khata, and stock.
- **Cash count check** (Reports): for each shop, the days when the owner's count was different from the worker's count, with the total short and extra.

**Step 6: helpers**
- **UPI import:** load the CSV statement of a shop's bank account. The app adds the credits of each day and sets the UPI total of that day. A second import of the same file changes nothing.
- **WhatsApp reminder:** a "Remind" link on each due opens WhatsApp with the name and amount filled in.
- **Read bill photo (AI):** fills the purchase lines from a photo. You check them before you save. It is off until you set `BILL_READER=on` and `BILL_READER_MODEL` (an AI Gateway model name that can read images). It also needs AI Gateway access on Vercel.

**Step 5: reports**
- **Reports:** for each shop, sales (cash + UPI + khata credit − repayments) less goods sent, distributor bills and expenses. Also common expenses, other income, outside sales, stock value, expenses by type, top items and a daily chart. Profit is an estimate: goods count as a cost on the day they are delivered to the shop.
- **Change history:** every changed amount, with who changed it and when.

**Step 4: credit**
- **Dues:** what we owe each supplier and what each buyer and khata customer owes us, oldest first. Payments go to the oldest open bill first.
- **Supplier page:** bills, payments, "Pay", and an opening due from before the app.
- **Kirana distributor bills:** a bill for one shop with an amount only. It does not touch godown stock.
- **Outside buyers:** relatives and friends. A margin for each buyer, or a fixed price for an item. A sale takes goods out of the godown at cost.
- **Khata (worker app):** customers of the shop, credit given, and payments in cash or UPI.

**Gaps closed**
- Packing ticks are saved on the server, so two phones see the same ticks. The packer can give a different quantity than ordered.
- Undo for a purchase, a stock count, a sale, a delivery and a khata entry. Undo is refused when later stock moves touched the same items.
- Edit and switch off accounts, suppliers and buyers. Opening balance of an account.
- Other income (not a shop sale).
- Low-stock list: set a "buy more below" level on an item.
- Item cost is the weighted average cost of the stock.
- Server errors in Hindi and English.

**Step 2: stock**
- **Items** shows the stock of each item in mixed units ("2 box · 3 strip"), with a search.
- **Purchase:** a wholesale bill adds stock, updates the average cost of the item, and takes the amount paid from an account. The rest is due to the supplier. The app warns about a repeated bill number.
- **Count stock:** enter what is on the racks; the app saves only the differences. The first count is the opening stock.
- **Mark delivered** on a packed shop takes its goods out of godown stock. "Undo delivery" puts them back.

**Step 3: money**
- **Balances** of cash in hand and each bank account.
- **Close the day:** your cash count next to the worker's count, and the UPI total of each shop.
- **Expenses** (rent, wages, electricity, petrol, godown, other), for one shop or common.
- **Transfers** between accounts.
- Money entries are never deleted. "Reverse" adds a correcting entry, and changes to a cash count are kept in the audit log.

**Step 1: orders**

- **Login** with a phone number and a PIN. After 5 wrong PINs, the account locks for 15 minutes.
- **Worker order screen.** A grid of items with photos and local names, + and − buttons, units (packet, strip, box), search, "Copy last order", and the cash count for the day. If the phone has no network, the order stays on the phone and sends when the network returns.
- **Owner "Today" screen.** Which shops sent their order, the number of lines, and the cash of each shop. "Start packing" stops changes from workers.
- **Owner order screen.** The owner can check or change an order, or type in a paper list.
- **Packing.** One shop at a time: its items in rack order, ticks, and "Next shop" when the bag is full.
- **Items.** Name, other names, rack, units and a photo. The app makes photos small before upload.
- **Shops and people.** Add shops, workers and owners. Set a new PIN. Stop the access of a person.
- **Hindi and English** on every screen.
- **Installs as an app** (PWA) from Chrome on Android.

An order sent before 6 AM (India time) is for the same morning. A later order is for the next morning.

## Run on your computer

You need Node.js 22 or later and Docker.

```sh
npm install
cp .env.example .env        # then change OWNER_PHONE and OWNER_PIN
npm run db:up               # starts Postgres in Docker on port 5434
npx prisma migrate dev      # makes the tables
npm run db:seed             # makes the owner login (and sample data if SEED_SAMPLE=true)
npm run dev                 # opens http://localhost:3000
```

Checks:

```sh
npm test                    # unit tests
npm run test:db             # database tests (needs npm run db:up)
npm run typecheck
npm run lint
```

## Put it on the internet (Vercel and Neon)

1. Make a Postgres database on [Neon](https://neon.tech). Copy its connection string.
2. Import this GitHub repo in [Vercel](https://vercel.com/new).
3. In Vercel, add the environment variable `DATABASE_URL` with the Neon connection string.
4. Deploy. The `vercel-build` script makes the tables before each build.
   Optional: set `BILL_READER=on` and `BILL_READER_MODEL` to turn on bill-photo reading.
5. On your computer, put the Neon `DATABASE_URL` in `.env`, set `SEED_SAMPLE="false"`, and run `npm run db:seed` one time to make the owner login.

## Tech

- Next.js 16 (App Router) as a PWA. `public/sw.js` is a small service worker that keeps the app files and the order screen on the phone.
- Postgres with Prisma 7.
- Money is stored in paise as whole numbers. Every change to a cash count goes into `AuditLog`.
