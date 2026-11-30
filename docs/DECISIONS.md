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
- **`bills.created_at`** and **`invoice_counters (fy, last_number)`**: the counter makes invoice numbers
  sequential and never reused. (Originally assigned at draft creation — superseded below: now at approval.)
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

## 2026-11-29 — Invoice numbers assigned at approval (supersedes the Phase 0 choice)

`bills.invoice_number` is nullable. A DRAFT has no number and the UI shows "DRAFT". The number is taken from
`invoice_counters` when the bill is APPROVED, so GST invoice numbers are sequential per financial year with no
gaps from rejected drafts. A REJECTED draft never gets a number.

## 2026-11-29 — Place of supply = delivery site's state

For transported goods the place of supply is where delivery ends, so GST uses the **site's `state_code`**, not
the customer GSTIN. Site state == business state_code "23" → CGST 2.5% + SGST 2.5%; otherwise IGST 5%.
Patel Infra keeps its Maharashtra GSTIN (27…); a fourth Patel Infra site, **Nagpur (site_7, state 27)**, with its
own weighbridge (wb_6, Hingna) and a 3-toll route (route_7: Betul, Multai, Pandhurna), makes IGST demoable.
CLAUDE.md section 12.1 updated to match.

## 2026-11-30 — Rule parser (Phase 1) judgement calls

- **Pure parser.** `parseCommand(text, context)` gets master data, active trips and the pending command through
  `ParseContext`; `lib/parser/` never imports the DB. Tests pass seed data in directly.
- **Time defaults (Asia/Kolkata, fixed +05:30):** a day word with no time ("kal tak") → 18:00 that day; a time of
  day with no day word → today, or tomorrow if already past; "5 baje" with no subah/shaam → hours 1–6 read as PM.
- **Fuzzy matching guards:** names match fuzzily only for words longer than 4 letters, never common words, and the
  first letter must agree (keeps "Rakesh" ≠ "Mahesh"). Misspelt number words (edit distance 1) count only next to a
  unit, rupee or fraction word, so "chali gayi" is never 40.
- **"matlab"** is both filler (hidden from `heard`) and a correction marker (kept in tokens). **"haan toh"** is
  removed as a phrase so it never reads as CONFIRM.
- **Corrections:** for every field the last mention wins; a bare number right after a marker (nahi / sorry /
  matlab / I mean) takes the field of the value before it ("rate 60 sorry 61" → 61).
- **Bills:** a bare number after the quantity is the rate when no rupee word is said ("30 ton 61").
- **Partial confirmation** ("receiver ko mat bhejo") returns intent `CLARIFICATION_ANSWER` with
  `skipContactRoles`; it never confirms. Bare "nahi" with a pending card is CANCEL.
- **Ambiguity narrowing:** an ambiguous truck/driver is resolved when exactly one candidate has an active trip in
  the stage the intent targets (and, in a chat, belongs to that chat's site/weighbridge/driver).
- **Noise (section 9.4):** with nothing pending, yes/no words, one-word input, and intents with no recognised
  entity (e.g. "nikal gayi" with no truck) return UNKNOWN.

## 2026-11-30 — Phase 2: commands, state machine, messaging

- **One open pending command per source** (owner, or each simulator chat). A clarification answer, CONFIRM or
  CANCEL applies to it; a new command that produces a question or a card cancels and replaces it. A command that
  is BLOCKED or not understood leaves the open one untouched. **STATUS_QUERY does not replace** an open card: it is
  answered immediately and logged as a DONE row.
- **Voice "haan" / "rehne do"** return `CONFIRM_PENDING` / `CANCEL_PENDING`; the client then calls
  `/api/command/[id]/confirm` or `/cancel`, so `/api/command` itself never executes anything.
- **Idempotent confirm:** confirm runs in one `IMMEDIATE` transaction; the row becomes DONE with the
  ExecutionResult stored in `pending_commands.result`. A second confirm returns that stored result.
- **What the card shows is what is sent:** `lib/trips/plan.ts` renders messages for both the preview and the send,
  with stable keys (`order.receiver`, `loading.driver`, `dispatch.driver`, `dispatch.receiver`, `bill.customer`).
  The send re-renders at confirm time, so a dispatch ETA reflects the moment of confirmation. Unticked or
  `skipMessages` keys are not sent and are logged as `MESSAGE_SKIPPED` events.
- **Dispatch refused** (bill not approved), by voice or button, records a `DISPATCH_BLOCKED` event and an owner
  alert (a notification, not a state change), then returns BLOCKED / 409.
- **A bill command on a trip that already has a DRAFT updates that draft** instead of creating a second one.
- **ETA** = dispatch time + the site route's `totalMinutes` converted with `DEMO_TIME_SCALE` (real clock time, so
  the 3-minute demo and the messages agree).
- **Simulator facts without owner confirmation:** weighbridge weight only at AT_WEIGHBRIDGE; receiver "maal mil
  gaya" only at WEIGHED. Otherwise a polite reply goes back in that chat and nothing changes. Weight is compared
  with the approved bill's quantity (else the ordered quantity); > 1% → owner alert with both values and kg.
- **`/api/command` with a chat source** is handled exactly like `/api/simulator/reply`.
- **Schema version** (`PRAGMA user_version`, now 2): a database from an older phase is dropped and reseeded on open
  (demo data only), instead of failing on missing columns.
- **Master-data lists keep seed order** (not alphabetical), so questions read "रमेश यादव या रमेश पटेल?".
- **Contract additions (all optional/additive):** `ParsedCommand.unknownEntities`, `PendingCommand.card`,
  `ConfirmationCard.corrections` + `stageAfter`, `ExecutionResult.stage`, `StateResponse.serverTime` +
  `pendingBySource` + `contactsByRole`.

## 2026-11-30 — Phases 3+4: screens and voice

- **Devanagari rep names:** `customers.default_rep_name_hi` and `sites.rep_name_hi` (nullable; schema version 3).
  Hindi templates use them and fall back to the Roman name. Weighbridge operator names are still Roman only.
- **`GET /api/dictionary-words` is `text/plain`** (one word per line, no duplicates, case-insensitive) because it is
  copied straight to the clipboard; this replaces the JSON shape noted for it in Phase 0. It lists customer, site,
  driver, material and toll names in Roman and Devanagari, plus truck numbers in display form.
- **New customers/sites** always get their own names (Roman + Hindi) as aliases, so the parser recognises them at
  once; a new site is also added to its weighbridge's `near_site_ids`.
- **One poller for the whole app:** `StateProvider` (in the root layout) polls `/api/state` every 2.5 s and posts
  `/api/tick` every 5 s; every screen reads it through `usePollingState()`. It does a full reload every ~30 s and
  after any error, so a server restart or a reset from another tab is picked up.
- **No hydration mismatches:** all data (and therefore every time) is fetched and formatted on the client with
  Intl en-IN / Asia/Kolkata. Browser-only values (now, URL params, speech support) use `useSyncExternalStore`,
  which also satisfies the React compiler lint rules (no setState in effects, no impure render).
- **Card checkboxes** are derived from the card version (pending id + server `selected` flags), so a voice
  "receiver ko mat bhejo" resets the local ticks to what the server now says.
- **Voice confirm/cancel in the UI:** "haan bhej do" → `/api/command` returns CONFIRM_PENDING → the console calls
  `/confirm` with the currently unticked messages as `skipMessages`.
- **BLOCKED and noise results keep the text in the box** (so the owner can fix and resend); successful commands clear it.
- **TTS speaks only after a user action:** clarification questions and status answers right after Enter/Send, and
  voice notes only when their play button is pressed. Voices are primed on mount (Chrome loads them async).
- **Unread badges** in the simulator are kept in memory (reset on reload) — enough for the demo.
- **Components live in `components/`**, browser helpers in `lib/client/`.

## 2026-11-30 — UI redesign and UI languages

- **Three UI languages, one at a time:** Hinglish (Roman Hindi, the default), हिंदी (Devanagari) and English,
  picked with a switch in the header like a theme picker. Labels are no longer shown in two languages side by side.
  The choice is stored in the `gkh_lang` cookie (read by `app/layout.tsx`, so the first render is already in the right
  language) and in React state (`lib/i18n`), so a switch updates every screen at once.
- **What changes with the language:** all UI labels (`lib/i18n/strings.ts`, `[Hinglish, हिंदी, English]`) and all
  owner-facing text the server generates — notices, clarification questions, card titles/labels/date values/warnings,
  blocked and noise replies, status answers, errors and owner alerts.
- **What does not change:** messages sent to contacts (driver voice notes, receiver/kanta/customer messages). They stay
  in the language the contact receives; driver voice notes must be Devanagari for the Hindi TTS voice.
- **Contract (additive):** `…Hinglish` fields next to the existing `…Hi`/`…En` (`noticeHinglish`, `questionHinglish`,
  `titleHinglish`, `labelHinglish`, `textHinglish`, `messageHinglish`), `CardField.valueHi`/`valueHinglish` for values
  that read differently (dates), `ConfirmationCard.warningsI18n`, `Message.textEn`/`textHinglish` (owner alerts only),
  `TRIP_STAGE_LABELS` gained `hinglish`, plus `Lang`, `LANGS`, `LocalizedText`. `AppError`'s Hindi argument may be
  `{ hi, hinglish }`. Clients fall back to English when a Hinglish field is missing.
- **Schema version 4:** `messages.text_en` and `messages.text_hinglish` (nullable) for owner alerts.
- **Speech output follows the UI language** only where it sounds right: English mode speaks the English question; Hinglish
  and Hindi modes speak the Devanagari text (a Hindi voice reads Roman Hindi badly).
- **Visual direction — "highway and number plate":** truck numbers are drawn as Indian number plates (white plate, black
  border, blue IND strip); highway-sign green (`road`) for the main action; truck yellow (`truck`) for "the owner or munim
  must act" (draft bills, confirm cards, pending stages); calm white cards on a cool grey page. Tokens live in
  `app/globals.css` (`@theme`). Fonts: Mukta (Latin + Devanagari in one family) for text, Baloo 2 for headings.
- **Console layout:** four-step strip (Order → Loading → Bill → Ravana) with the current step highlighted, the command box,
  one "Agla kadam" example built from the trip in progress (fills the box; never sends), the confirm card, and active
  trucks; on the right, alerts and live chats (only contacts that received messages, newest first, openable in place).
- **Chats screen:** WhatsApp-style two panes — recent chats on top, idle contacts folded by role; one pane at a time on
  phones. "Seen" state is shared between the Console panel and the Chats screen (in memory).
- **Navigation:** top tabs on wide screens, a bottom tab bar on phones (no sideways scrolling). System status and Reset demo
  moved into a settings menu (gear), since the owner never needs them during a trip.

## 2026-11-30 — Add customers by voice, demo trips, Highway colours

- **Customers and sites are added by speaking** (Customers screen). One sentence, dictated with Wispr Flow or typed, goes to
  `POST /api/customers/parse` (`lib/parser/contacts.ts`), which returns form fields only — nothing is saved. The form opens
  filled: heard fields in yellow ("Bola"), fields the app worked out in dashed blue ("Andaza": Hindi/Roman spelling, state
  code from the PIN), missing required fields in red with a one-line list. Speaking again changes only the fields it
  mentions; any field can be edited; Save uses the existing `POST /api/customers` / `/api/sites`. "Fill the form yourself"
  opens the same form empty. Rule-based like the command parser: clauses split on commas/"aur", phones (10 digits,
  optional +91), GSTIN and PIN by pattern, clause labels from keywords (receiver, number, address, pin, GST, kanta, route,
  "log … bolte hain"), "unka/uska number" → the last person named; customers matched by alias, weighbridges/routes by name.
- **Hindi names are filled automatically** by a small Roman ⇄ Devanagari converter (`lib/parser/translit.ts`): letter rules
  plus fixed spellings for common business words, surnames and MP places. It is a first guess, always shown for editing,
  and also runs when a name field is left in the manual form. No transliteration library (section 3: keep deps small).
- **State code from the PIN** (first two digits → GST state code; 45–48 → 23 MP, 40–44 → 27 Maharashtra, …), editable.
- **Demo trips are loaded with the seed** (team choice: "always there from the start") by `lib/trips/demo.ts`, using the real
  operations and chat handler with timestamps earlier today: MP 13 GA 7788 / Suresh → Verma Builders DELIVERED (weight 300 kg
  short → alert), MP 09 HG 4521 / Mahesh → Patel Infra Dewas IN_TRANSIT (two tolls crossed), MP 04 HE 1122 / Gopal → Patel
  Infra Bhauri AT_WEIGHBRIDGE (the kanta chat can reply with the weight, then the receiver "maal mil gaya"). They avoid the
  trucks, drivers and Sharma sites of the section 18 demo, which a test runs on top of them (invoice numbers then start at
  0004). Seed gained driver **Gopal Meena** (drv_5) and truck **MP 04 HE 1122** (trk_5) for this.
  `getDb()` and Reset demo load them; `openDatabase()` alone (tests) does not unless `{ demoTrips: true }`.
  **Phase 6 note:** toll crossings here write `TOLL_CROSSED` with payload `{ toll }` and a receiver update; demo times are
  real clock minutes, not DEMO_TIME_SCALE minutes, so the missed-checkpoint rule should treat already-crossed tolls as done.
- **Contact sentences are parsed by field label, in any order** (revised after the owner's test). Labels ("naam", "number",
  "main number", "GST", "receiver", "pata", "pin", "kanta", "sites") are found wherever they are; each takes the words after
  it, or before it when nothing follows ("श्रीधाम Traders के नाम से", "Mohan Gupta receiver hain"). "unka/unki/unke" points to
  the last person named; "nahi/sorry" keeps only what follows, even in its own clause. A clause with no label is the name
  only if none is set yet (it used to become the receiver, which put "बाकी details मैंने आपको दे दी" in the receiver field).
  Words that fill no field come back as `unused` and are shown ("This part didn't fill any field: …").
- **Misheard numbers are kept, not dropped.** A phone-like number of the wrong length (Wispr wrote 11 digits) or a
  GSTIN-like code after "GST" that is not 15 valid characters fills the field as heard; the form marks it red "Check" with
  the reason ("needs 10 digits") and will not save until it is fixed. A 10-digit phone typed by hand is formatted as
  "+91 XXXXX XXXXX" on leaving the field.
- **Sites named with a customer** ("unki sites Kolar aur Mandideep") fill an optional "Its sites" field. They are not saved
  with the customer (a site needs its address and PIN); after saving, one button per site opens the site form with the
  customer and site name filled, so only the address, PIN and receiver remain to be said.
- **Mixed-script names** ("श्रीधाम Traders") are converted word by word: Roman "Shreedham Traders", Hindi "श्रीधाम ट्रेडर्स".
- **On-screen "Say this" sentence** on the add-customer / add-site box, covering every field (sites for a customer;
  weighbridge and route for a site), so a judge can read it out with Wispr Flow. "Use an example" still fills it.
- **Customer, weighbridge and route are text boxes with suggestions, not dropdowns**: Wispr Flow cannot type into a
  `<select>`. What is typed or dictated is matched to the list (`lib/parser/choice.ts`: exact name/alias, else the unique
  best word match, Devanagari via transliteration; "Misrod" → Misrod Dharam Kanta). No match → "Not in the list". Text
  inputs also take the box's value on blur, in case a dictation tool inserted text without an input event.
- **Browser mic "network" error:** Chrome's default recogniser runs on Google's servers, so it fails offline, behind a
  VPN/firewall, or in Chromium browsers without Google's speech service (VS Code's built-in browser, Brave, Arc). The app
  now says so, retries with Chrome's on-device recogniser (`processLocally`, Chrome 139+) when the language pack is
  installed, and offers a one-click download when it is not. Wispr Flow (Path A) stays the main way to speak.
- **Adding customers/sites works in India's main languages (demo scope):** Bengali, Marathi, Gujarati, Punjabi, Tamil,
  Telugu, Kannada, Malayalam, Odia and Urdu, besides Hindi/Hinglish/English. `lib/parser/scripts.ts` turns other Indian
  scripts into Devanagari letter by letter (they share Devanagari's Unicode layout; a few script-only letters are mapped
  by hand) and Urdu through a letter table; `lib/parser/languages.ts` holds each language's field words (name, number,
  receiver, address, "their", "and", …), passed through the same conversion. The existing parser and Hindi ⇄ Roman
  spelling then fill both name fields, marked as guessed. Limits: Tamil has no g/d/b letters (குப்தா → "Kupta"), Urdu
  omits short vowels (گپتا → "Gapata"); names are always editable. Unknown scripts fill nothing and are listed as not
  understood. The order/bill command parser (section 8) is unchanged: Hindi, Hinglish, English.
- **Colours — "Highway":** slate-blue header bar (`slate` #1E3A5F, like a highway signboard) with white text and an amber
  marker under the active tab; road green stays the action colour; amber (`truck`, now #E5A50A) for "needs you"; card
  headers get a soft tint by meaning (slate = lists, green = WhatsApp chats, amber = alerts). Page titles have an amber
  edge marker; h1/h2 are slate. No other colours were added.

## 2026-11-30 — Part 1: bill PDF, print view, e-way bill panel

- **Fonts:** Noto Sans Regular + Bold, static TTF from the Noto project (notofonts/latin-greek-cyrillic, OFL 1.1, licence in
  `assets/fonts/OFL.txt`), registered in pdfkit so "₹" prints. If the files are ever missing the PDF falls back to
  Helvetica and "Rs." instead of failing. Found at runtime via `process.cwd()/assets/fonts` (the Docker WORKDIR is /app).
- **One bill document loader** (`lib/billing/document.ts`) feeds the PDF, the print view and the e-way panel
  (`GET /api/bills/[id]/document`), so the three never disagree.
- **Roman text only on the bill:** names/addresses that contain Hindi or another Indian script (a site added by voice in
  Hindi) are spelled in Roman with the app's transliteration; anything still non-Latin is dropped rather than printed as
  empty boxes.
- **Bill date** = approval date (draft date before approval), dd/mm/yyyy in Asia/Kolkata. Drafts print "DRAFT" as the
  number and as a watermark.
- **E-way bill:** fields only for APPROVED bills over ₹50,000 (they need the invoice number). Recipient without GSTIN →
  "URP" (unregistered person), as the portal expects; value = invoice total incl. GST, with "confirm the consignment value
  with your accountant". Vehicle number without spaces (portal format).

## 2026-11-30 — Part 2: tracking, weighbridge, delivery

- **Checkpoints table** (schema v5) instead of recomputing from events: one row per toll point of a dispatched trip with
  `expected_at` = dispatch + minutesFromDispatch (DEMO_TIME_SCALE), `crossed_at`, and Part 3's follow-up columns. Schema
  bump drops and reseeds older demo databases, as before.
- **Crossing a named or later toll** (a driver says "Ashta paar") marks the earlier tolls crossed too; ETA = now + the rest
  of the route (route total − the toll's minutes).
- **Driver location replies** match toll names and aliases of every route (the trip's own route first, longest alias wins,
  fuzzy for words over 4 letters). On the trip's route they cross tolls; off-route places only set the last location.
  This runs before any intent in the DRIVER chat, so "nikal gaye" there is never a dispatch.
- **Auto-run is a DB flag processed by `/api/tick`** (no timers): due tolls are crossed in order, then the truck arrives
  when the rest of the route has passed since the last crossing. Starting auto-run on a trip whose next toll is already
  overdue moves the remaining tolls forward (first one in 5 demo minutes, spacing kept), so a trip dispatched long ago
  still plays out visibly. Arrival (button or auto) ends auto-run.
- **Arrive at weighbridge stays allowed with tolls not crossed** (short demos), as asked.
- **Demo trip 2's last toll is due in real minutes** (like its ETA), so missed-checkpoint follow-ups do not fire as soon as
  the app opens; "Next toll" or auto-run move it on.

## 2026-11-30 — Part 3: missed checkpoints

- **One follow-up at a time per trip:** only the first toll that is neither crossed nor answered is chased, so a silent
  driver gets one question (and one repeat), not one per toll. After the owner alert the trip stays quiet until the driver
  replies with a place or a toll is crossed; then the next overdue toll can start a new follow-up. The alert is never
  repeated for the same checkpoint (`alerted_at`).
- **Timings in demo minutes** from the toll's expected time: ask at +15, ask again 10 after the first ask, alert 30 after
  the first ask (if a tick arrives late, the ask-again is skipped rather than sent together with the alert).
- **A location reply clears every overdue, uncrossed checkpoint** (and crosses the named toll and earlier ones on the
  trip's route).

## 2026-11-30 — Part 4: no AI parser

- **The optional AI parser (section 10 / Phase 7) is not built** (team decision for the submission). Its keys
  (`OPENAI_API_KEY`, `ANTHROPIC_API_KEY`) are removed everywhere, and so is `PUBLIC_DEMO`, whose only job was to limit
  paid AI calls. The only setting left is `DEMO_TIME_SCALE`; capabilities report `parser: "RULES"` only. The rule parser
  remains the whole "text → actions" path, as the judges run it.

## 2026-11-30 — Owner screens follow the UI language

- **Messages keep their Hindi original and carry English + Hinglish versions.** Contacts receive the Hindi (Chats shows
  exactly that); the owner's trip timeline shows the version for the selected language. Inbound replies have no
  translation and are shown as written. Addresses stay as stored (Roman), since the bill PDF needs Roman text.

## 2026-11-30 — Browser mic switched off

- **Team decision: speaking is done with the Wispr Flow app only, for now.** The browser speech-recognition mic button
  (section 9.2, Path B) is removed from every voice box (Console, Chats, Customers); in its place each box says how to
  speak with Flow (click the box → start Flow → speak → Enter, and where to get the app). Typing and the example chips
  still work for judges without Flow. `lib/client/useSpeechRecognition.ts` is kept, unused, so the mic can come back.

## 2026-11-30 — Ready for hosting

- **`DB_DIR` (optional):** the database file goes to `$DB_DIR/app.db` when set, so a host's persistent volume can be
  mounted there without hiding the seed files in `data/`. Unset → `data/app.db` as before (docker compose unchanged).
- **Port from `$PORT`** in the Dockerfile (default 3000), for hosts that assign one.
- **`.dockerignore` also excludes `data/app.db-*`** (SQLite WAL/SHM files from a developer machine were being copied
  into the image).
- **One shared demo:** a hosted link has one database for every visitor (and one pending command for "the owner"), so
  two people speaking at the same moment can see each other's cards. Fine for judging one at a time; Reset demo restores it.

## 2026-11-30 — Steel bars and cement added (team decision)

- **The real pilot business sells steel and cement**, so the catalogue gains steel bars (sariya 8/10/12/16/20/25 mm,
  HSN 7214) and cement (OPC 53, HSN 2523), both GST 18% (cement moved from 28% to 18% in September 2025 — confirm with the
  accountant). Gitti stays (CLAUDE.md section 18 demo and its tests are unchanged).
- **Sizes:** a size with a steel word ("12 mm sariya", "16 TMT", "सरिया 12 mm") is the steel bar; a size alone is gitti
  where gitti has that size ("10 mm" = 10 mm gitti, as before), else the only material of that size ("12 mm" = sariya).
  Steel is recognised by HSN 72xx, so no schema change. Bare "sariya" asks which size.
- **Cement in bags:** "bori / bag / katta / बोरी" = 50 kg, so "200 bori" = 10 t; rates stay per ton.
- **GST shown per material** on the confirmation card, Bills screen, PDF and print view (no more hard-coded 2.5%/5% or
  "HSN 2517" footer).

