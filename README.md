# ParaKhata 24/7

![image alt](https://github.com/srayanabiswas16-code/ParaKhata/blob/aee8cce0e65c1ff19cb85f2fe160f1661845010b/readme-banner.jpg)]

A memory-backed khata and late-night order desk for a neighbourhood departmental store in Kolkata.
Built for Studio1 Buildathon 2026, PS-02 (Digital Khata for Neighbourhood Retail), on **Path 1: Geniffy inside a product**.

Customers send orders like *"2 kg atta, 1 litre mustard oil, 500g sugar"* or *"same as last time"*. The owner sees a
parsed draft, the customer's open dues, today's deliveries and collections, and what Geniffy remembers about that customer.

## Setup

```bash
npm install
cp .env.example .env.local      # then put your key in GENIFFY_API_KEY
npm run dev                     # http://localhost:3000
```

Production check: `npm run build && npm start`. Needs Node 18+ (tested on Node 22).

| Variable | Required | Purpose |
| --- | --- | --- |
| `GENIFFY_API_KEY` | For memory | Read only on the server, in `src/lib/memory.ts`. Create one at https://geniffy.com/app/keys. Without it a banner shows and orders and dues still work. |
| `OPENAI_API_KEY` | No | Used only for message fragments the built-in rules cannot read. Output is validated with zod and falls back to rules. |
| `OPENAI_MODEL` | No | Defaults to `gpt-4o-mini`. |
| `PARAKHATA_DB` | No | Path of the SQLite file. Defaults to `data/parakhata.db`. |

## Where Geniffy is used

| What | File |
| --- | --- |
| The only module that imports `geniffy`: one shared client, `recall`, `rememberOrder`, `rememberPayment`, `rememberPromise`, `contextFor`, `forgetShop` | [`src/lib/memory.ts`](src/lib/memory.ts) |
| Recall **before** drafting | [`src/app/api/orders/parse/route.ts`](src/app/api/orders/parse/route.ts) |
| Save after the owner confirms an order | [`src/app/api/orders/route.ts`](src/app/api/orders/route.ts) |
| Save a payment and correct the stale due note | [`src/app/api/payments/route.ts`](src/app/api/payments/route.ts) |
| "What do you remember?" panel | [`src/components/MemoryPanel.tsx`](src/components/MemoryPanel.tsx), [`src/app/api/memory/route.ts`](src/app/api/memory/route.ts) |
| Erase shop memory (typed confirmation) | [`src/components/ForgetShop.tsx`](src/components/ForgetShop.tsx), [`src/app/api/forget/route.ts`](src/app/api/forget/route.ts) |
| Memory self-test | [`scripts/test-memory.ts`](scripts/test-memory.ts) |

How it works: one Geniffy space per shop (`shop_demo`). Notes are plain sentences that start with the customer id and name,
so `recall()` can keep only the lines about the customer being served. Only facts are saved: what the customer said, what
the owner confirmed, and what was actually paid. Nothing the parser or a model guessed is saved. Orders, payments and
promises use an `externalId`, so saving the same record twice updates it instead of duplicating it.

## Demo script

1. Click **Demo mode: reset data**. Rina now has a ₹900 order from 7 days ago with ₹450 paid and ₹450 due, also saved to Geniffy.
2. Open Rina's thread and send `2 kg atta, 1 litre mustard oil, 500g sugar`. The draft totals ₹900.
3. Set **Paid now** to 450 and click **Record payment**. The order is confirmed with ₹450 due, and the order and payment notes go to Geniffy.
4. Click **Reset chat**, then send `same as last time`. The previous basket comes back with a **Recalled from Geniffy** stamp listing the memory lines used. Open dues show in red.
5. Look at **Today**: Rina is under both Deliveries and Collections.
6. Open **What do you remember about Rina Das?** to see the dated order and payment notes. New notes can take up to a minute to appear while Geniffy learns them.

Try also: `same as last week, plus 2 kg atta`, `aadha kilo cheeni, 1 dozen dim, half payment kal shaam tak`.

Check memory on its own: `GENIFFY_API_KEY=... npm run test:memory` writes a note, waits with `sources.wait()`, checks the briefing, then erases the test space.

## Layout

```
src/lib/        db.ts  catalog.ts  parse-order.ts  memory.ts  service.ts  llm.ts  dates.ts
src/app/        page.tsx (owner console)  khata/  store/  api/
src/components/ Console.tsx  MemoryPanel.tsx  ForgetShop.tsx
scripts/        test-memory.ts
```

## Known limits

- **No sign-in.** One seeded shop (`shop_demo`). See the TODO in `src/lib/db.ts`. The public storefront endpoint has no rate limit or spam protection.
- **Demo rates are tuned** so the scripted basket totals exactly ₹900 (atta ₹170/kg, mustard oil ₹520/L, sugar ₹80/kg). Real prices differ; every rate is editable in the draft.
- **Two ₹450 dues.** Rina's seeded order and the order from step 3 each carry ₹450, so her open dues read ₹900 with a per-order breakdown.
- **Correcting a stale due note is best effort.** `memories.correct()` runs only if Geniffy has already learned the order note and kept its `Ref ORD-…` id. Otherwise the payment note alone states the new due. The "payment promised" note is not corrected.
- **The ledger is the source of truth for "same as last time".** Memory is shown and recalled, but replay reads SQLite.
- **Memory recall is per shop, filtered by customer** on the server by id and name. Two customers who share a first name are told apart by their id and full name.
- `orders` has an extra `delivery_slot` column beyond the brief's data model, for the delivery slot field.
- The parser covers the listed aliases and phrases, not free-form language. Unreadable fragments are listed so the owner can add them by hand.
- Tested here against a local mock of the Geniffy API, not the live service.
