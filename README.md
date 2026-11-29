# godown

An app to run a central godown that supplies four paan shops, one kirana shop and some outside buyers.

The app replaces the paper order lists and the account book. It records:

- the nightly orders from each shop
- the morning pick list and deliveries from the godown
- the stock in the godown
- cash and UPI sales of each shop
- purchases from wholesalers and distributors, and the amounts due to them
- credit (khata) for customers and outside buyers
- expenses, and the profit of each shop

It is a PWA: workers install it from a link on their Android phones. It works without a network and sends the data when the network returns.

## Status

Planning. Read the full plan in [docs/PLAN.md](docs/PLAN.md).

## Tech

- Next.js PWA (Serwist for offline support)
- Postgres on Neon, with Prisma
- Hosted on Vercel
