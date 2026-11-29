# godown

An app to run a central godown that supplies four paan shops, one kirana shop and some outside buyers.

The app replaces the paper order lists and the account book. Read the full plan in [docs/PLAN.md](docs/PLAN.md).

## What works now (build steps 1 to 3)

**Step 2: stock**
- **Items** shows the stock of each item in mixed units ("2 box · 3 strip"), with a search.
- **Purchase:** a wholesale bill adds stock, updates the item cost, and takes the amount paid from an account. The rest is due to the supplier.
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
npm test
npm run typecheck
npm run lint
```

## Put it on the internet (Vercel and Neon)

1. Make a Postgres database on [Neon](https://neon.tech). Copy its connection string.
2. Import this GitHub repo in [Vercel](https://vercel.com/new).
3. In Vercel, add the environment variable `DATABASE_URL` with the Neon connection string.
4. Deploy. The `vercel-build` script makes the tables before each build.
5. On your computer, put the Neon `DATABASE_URL` in `.env`, set `SEED_SAMPLE="false"`, and run `npm run db:seed` one time to make the owner login.

## Tech

- Next.js 16 (App Router) as a PWA. `public/sw.js` is a small service worker that keeps the app files and the order screen on the phone.
- Postgres with Prisma 7.
- Money is stored in paise as whole numbers. Every change to a cash count goes into `AuditLog`.
