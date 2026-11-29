# Decisions

Decisions not covered by CLAUDE.md, newest last.

## 2026-11-29 — Environment pinning

Node 22 LTS pinned; npm ci + package-lock.json for exact installs; requirements.lock is the readable summary.

## 2026-11-29 — Next.js 16.4.6 without Cache Components

The repo was empty, so the app was created with create-next-app@16.4.6 (latest stable; needs Node >=20.9, fine on 22).
Its template turns on `cacheComponents` and `partialPrefetching` (which requires it). In Next 16, `export const dynamic`
is removed when Cache Components is on, but CLAUDE.md section 13 uses `export const dynamic = 'force-dynamic'` for
DB-reading pages. Both options are off so CLAUDE.md works as written. `serverExternalPackages` is the correct key.

## 2026-11-29 — @types/node 22

The template pins `@types/node@^20`; vitest 5 requires `^22 || >=24`. We run Node 22, so `@types/node@22` is correct.

## 2026-11-29 — Phase 0 data model additions (beyond CLAUDE.md section 7)

- **`name_hi` on customers, sites, drivers, materials, and `nameHi` on route toll points.** Hindi templates
  (section 11) need a Devanagari display name ("शर्मा जी की कोलार रोड साइट", "सोनकच्छ टोल"); picking one
  out of the alias list would be fragile. It is the name as the owner says it, not a legal name.
- **Toll points also carry `aliases`**, so driver replies like "Sonkatch nikal gaye" can be matched (section 15).
- **`bills.created_at`** (invoice date) and **`invoice_counters (fy, last_number)`**: the counter makes invoice
  numbers sequential and never reused even after a bill is rejected. `invoice_number` is NOT NULL: it is
  assigned when the draft is created, and a rejected bill keeps its number.
- **`pending_commands.source`** (JSON: `"OWNER"` or `{contactRole, contactId}`), so a simulator-chat command
  and an owner command can be told apart when resolving the next utterance.
- **`business.id`** is fixed to 1 (single-row table).

## 2026-11-29 — Phase 0 contract choices (lib/types.ts)

- **`Message.contactId` per role:** DRIVER → driver id, RECEIVER_REP → **site id** (one receiver chat per site;
  rep = site rep or customer default), WEIGHBRIDGE → weighbridge id, CUSTOMER_MAIN → customer id,
  OWNER → `"owner"`. Owner Console alerts are OWNER-role messages.
- **`ParsedCommand` additions (all optional, so the section 8 shape still validates):** `alsoIntents` for combined
  sentences (CREATE_ORDER + ASSIGN_TRUCK), `fields.tripId`, `matches` (heard → resolved name, for the card),
  `skipContactRoles` ("receiver ko mat bhejo").
- **`/api/command` never executes**, even for "haan bhej do": it returns `CONFIRM_PENDING` / `CANCEL_PENDING`
  and the client calls `/api/command/[id]/confirm` or `/cancel`. Status queries return `INFO`.
- **Every route returns `{ ok, data | error }`**, including `/api/health` (`{ ok: true, data: { status, db } }`)
  and `/api/dictionary-words` (`{ words, text }`, `text` newline-joined for the clipboard).
- **`/api/state`** also returns `bills`, `events`, the open owner `pending` command and simulator `contacts`,
  so the Bills and Simulator screens can poll the same endpoint.
- **Bare surnames are not driver aliases** ("Patel" collides with Patel Infra, "Verma" with Verma Builders);
  clarification answers like "Yadav wala" match the candidates' full names instead.

## 2026-11-29 — Database initialisation

The DB is created and seeded lazily on the first `getDb()` call (first request after server start), not in
`instrumentation.ts`. Same effect for users, simpler, and `next build` never touches the database.
