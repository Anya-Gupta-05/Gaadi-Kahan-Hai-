# Progress — handover log

Relay mode (CLAUDE.md section 17): one person and one Claude Code session at a time, on `main`.
Read the latest entry before starting; add a new entry when you finish a phase.

Before starting: `git pull origin main` → `npm ci` (if package-lock.json changed) → `npm run lock:check`.
After a phase: `npm run lint` → `npm test` → `npm run build` → update this file → commit → `git push origin main`.

---

## Setup — Project environment

- **Status:** done
- **Date:** 2026-11-29 23:04 IST (commit `b78e98a`)
- **Built:** Node 22 LTS pinned (`.nvmrc`, `engines`, `.npmrc` with save-exact + engine-strict); Next.js 16.4.6
  app (TypeScript, ESLint, Tailwind 4, App Router); exact package versions; `requirements.lock` +
  `scripts/lock.mjs` (`npm run lock:write` / `lock:check`); Dockerfile (node:22-slim, with python3/make/g++
  for better-sqlite3 on arm64), docker-compose.yml, .dockerignore, .env.example, folder structure, README.
- **Tests:** none
- **Known issues:** `cacheComponents` is off on purpose (see DECISIONS.md), so `export const dynamic` works.

## Phase 0 — Foundation

- **Status:** done
- **Date:** 2026-11-29 23:17 IST (commit `dde217f`, merged to main via PR #1 at 23:27 IST)
- **Built:**
  - `lib/types.ts`: zod schemas + types for every table (section 7), the parser contract (section 8),
    every API route body/response (section 16), and the seed files.
  - `lib/db/`: SQLite singleton on globalThis, schema, idempotent seeding, `resetDatabase()`, row mappers,
    master-data read helpers (`getCatalog`, `listCustomersWithSites`, …).
  - `data/seed.json`, `data/business.json`, `data/owner-style.json` (fictional, with the section 7 ambiguities).
  - `GET /api/health`, `lib/config.ts` (capabilities), placeholder Owner Console showing seed counts.
- **Tests:** 9 (lib/db/__tests__/db.test.ts)
- **Known issues:** none. Contract choices are in DECISIONS.md.
- **Next step:** Phase 1 — rule-based Hinglish parser (section 8).

## Process change + contract decisions

- **Date:** 2026-11-29 23:45 IST
- Switched to **relay mode** on `main` (CLAUDE.md section 17); old branch `person-a/phase-0` deleted.
- **Invoice numbers are assigned at approval** (`bills.invoice_number` nullable; drafts show "DRAFT").
- **Place of supply = delivery site's state.** Added Patel Infra **Nagpur** site (site_7, Maharashtra, state 27)
  with weighbridge wb_6 and route_7, so IGST can be demoed. Seed is now 7 sites, 6 weighbridges, 7 routes.

## Phase 1 — Hinglish rule parser (section 8)

- **Status:** done
- **Date:** 2026-11-30 00:01 IST
- **Built (`lib/parser/`, pure — no DB access):**
  - `normalize.ts`: NFC, Devanagari digits, punctuation, glued "70mm"/"MP20GA3333", spoken "एमपी"/"em pee",
    filler and honorific removal.
  - `numbers.ts`: Hindi number words 0–100 (Roman + Devanagari, spelling variants, edit-distance-1 near units),
    English words, saade/sawa/paune/dedh/dhai, sau/hazaar, "point", digit-by-digit truck numbers incl. "double three".
  - `entities.ts`: alias matching (exact → fuzzy JW ≥ 0.88 / edit ≤ 2), trucks (full → RTO+last4 → last4),
    materials by size, quantities (ton/quintal/kilo, "tees ton do sau kilo"), rates, time words in IST,
    corrections (last value wins).
  - `intents.ts`: keyword signals (longest phrase first) + field-support scoring, skip-role detection.
  - `clarify.ts`: next question in section 8.5 priority (Hindi + English, with options) and answer resolution
    ("Yadav wala", "pehla", "doosra", site names, "MP 09 wala", numbers).
  - `rules.ts`: `parseCommand(text, context)` / `parseCommandSync` — pending CONFIRM/CANCEL/partial-skip/answer
    handling, combined order + truck sentences, chat-context trip resolution, noise rules.
  - `text.ts` (matchKey, Levenshtein, Jaro-Winkler) and `lexicon.ts` (all word lists — extend here).
- **Tests:** 157 total — 49 in `rules.test.ts` (all 25 section 8.7 examples, 6 Wispr Flow variants, clarification
  and context cases), 86 in `numbers.test.ts`, 13 in `normalize.test.ts`, 9 DB tests. Lint, build and
  `docker compose up --build` (no `.env`) all pass.
- **Sentences that needed special handling:**
  - "umm **haan toh** … **matlab** …" — "haan toh" removed as a phrase (else CONFIRM); "matlab" is filler *and* a
    correction marker.
  - "**nahi chahiye**" (CANCEL) vs "chahiye" (order); "**bill pass**" (approve) vs "bill"; "**maal mil gaya**" vs
    "mil gaya" — solved by matching the longest phrase first.
  - "**Yadav wala**" — bare surnames are not aliases (they collide with Patel Infra / Verma Builders), so answers
    match the offered options' names.
  - "गाड़ी नंबर **3333** का वज़न…" — two trucks end in 3333; resolved from the weighbridge chat's active trip.
  - "double three double three ka bill 30 ton **61**" — bare number after the quantity is the rate.
  - "**chali gayi**" must not become 40 (chalis); "**do teen ton**" is not 23; "**do sau kilo**" is 200.
- **Known issues / for later phases:**
  - Driver location replies ("Sonkatch nikal gaye") currently parse as DISPATCH. There is no location-update
    intent; Phase 6 should match toll aliases in driver-chat replies before (or instead of) the parser.
  - A full truck number that matches no truck ("MP 20 9999") yields `missing: ["truckId"]`, so the user is asked
    "which truck?" rather than told the number is unknown. Phase 2 can surface this better.
  - Fuzzy matching can map a similar name to a seed name (e.g. "Rakesh" → "Ramesh"); the card shows the
    correction ("heard → resolved") so the owner can catch it.
- **Next step:** Phase 2 — state machine, pending commands, /api/command + confirm/cancel, messaging layer and
  templates, /api/state, events.

## Phase 2 — State machine, commands, messaging, APIs (sections 6, 11, 12.1, 12.2, 16)

- **Status:** done
- **Date:** 2026-11-30 00:35 IST
- **Built:**
  - **Parser fix:** a full truck number that matches no truck ("MP 20 9999") → BLOCKED "यह गाड़ी लिस्ट में नहीं है"
    (`ParsedCommand.unknownEntities`); partial numbers ("3333") still ask which truck.
  - `lib/trips/stateMachine.ts` — the only place stages change; guards (dispatch needs BILLED, one active trip per
    truck naming the existing trip, no bill over an approved bill, reject → LOADING); STAGE_CHANGED event in the
    same transaction.
  - `lib/billing/calc.ts` — `computeBill` (paise maths, place of supply = site state), `financialYear` (IST,
    April–March), `formatInvoiceNumber`, `formatRupees`, e-way threshold. Invoice numbers come from
    `invoice_counters` inside the approval transaction.
  - `lib/trips/commands.ts` — `/api/command` (clarification or card, one open pending per source, status answered
    at once), idempotent `/confirm`, `/cancel`; CREATE_ORDER, ASSIGN_TRUCK (attach to the only ORDERED trip or ask
    "किस ऑर्डर के लिए?"), combined order + truck, CREATE_BILL (draft, no number), APPROVE_BILL by voice, DISPATCH.
  - `lib/trips/actions.ts` (all operations), `plan.ts` (message plan + keys), `service.ts` (button actions),
    `simulator.ts` (role-allowed chat replies), `state.ts` (`/api/state`), `repo.ts`, `lookup.ts`, `tx.ts`.
  - `lib/channels/` — `MessageChannel`, `SimulatedChannel`, `WhatsAppChannel` stub, `recordMessage` (inside
    transactions); `templates.ts` in Devanagari for order, loading, dispatch (driver + rep), bill (DOCUMENT,
    `/api/bills/{id}/pdf`), toll update, weighbridge arrival (3-way), weight report, missed checkpoint, owner
    alerts, and polite chat replies.
  - Routes: `/api/command`, `/api/command/[id]/confirm|cancel`, `/api/bills/[id]/approve|edit|reject`,
    `/api/trips/[id]/dispatch`, `/api/state`, `/api/simulator/reply`, `/api/demo/reset`, `/api/tick` (stub).
    All zod-validated, `{ ok, data | error }`, AppError → 400/404/409.
  - `lib/http.ts`, `lib/errors.ts`; schema version 2 with automatic rebuild of older dev databases.
- **Tests:** 284 total — 88 `stateMachine.test.ts` (every 9×9 transition + guards), 27 `flow.test.ts` (demo steps
  1–4 with exact recipients, double confirm, skipMessages, voice partial skip, replace/cancel, noise, combined
  order, corrections, status, unknown truck, dispatch blocked, busy truck, which order, bill after approval,
  voice approve, reject → re-bill = 0001, consecutive numbers, FY boundary, IGST Nagpur, edit, weighbridge within
  1% / mismatch / wrong stage, delivery, default-rep fallback, driver stored only, `/api/state`), 9 `calc.test.ts`,
  51 parser rules, 86 numbers, 13 normalize, 10 DB. Lint and build pass. In Docker with no `.env`, the demo flow
  was also driven over HTTP (order → Yadav wala → bill → approve → dispatch; double confirm; 400 on a bad body).
- **Known issues / for later phases:**
  - `/api/bills/{id}/pdf` does not exist yet (Phase 5), so the bill DOCUMENT link 404s until then.
  - `/api/trips/[id]/toll` and `/arrive`, the tick logic and auto-run are Phase 6. `arriveAtWeighbridge()` and
    `arriveById()` already exist in `lib/trips` (used by tests).
  - Driver replies ("Sonkatch nikal gaye") are stored only; location updates come in Phase 6.
  - `/api/customers`, `/api/sites` (Customers screen) and `/api/dictionary-words` are not built yet (Phases 3/4).
  - Receiver-rep names exist only in Roman script, so they appear in Roman inside Hindi messages.
  - Dispatch ETAs are compressed real time (DEMO_TIME_SCALE=60 → a 195-minute route arrives ~3 minutes later),
    so messages say e.g. "आज दोपहर 12:03 बजे".
- **Next step:** Phases 3+4 — all screens wired to the APIs, Wispr Flow command box, browser speech fallback,
  TTS voice notes.

## Phases 3+4 — Screens, Wispr Flow command box, browser speech, TTS (sections 9, 10, 14, 16)

- **Status:** done
- **Date:** 2026-11-30 01:05 IST
- **Built:**
  - **Handover fixes:** Devanagari receiver-rep names (`repNameHi`, `defaultRepNameHi`) used in Hindi messages;
    `GET/POST /api/customers`, `GET/POST /api/sites` (zod, aliases in both scripts); `GET /api/dictionary-words`
    (text/plain, 66 words for the seed).
  - **Client plumbing (`lib/client/`):** `StateProvider` / `usePollingState` (poll 2.5 s, tick 5 s, merge by id,
    pause when hidden, full reload on errors), `api.ts`, `format.ts` (Intl en-IN, Asia/Kolkata), `hooks.ts`
    (`useNow`, `useIsClient`, `useQueryParam`), `tts.ts` (hi-IN voice, async voices, cancel before speak),
    `useSpeechRecognition.ts` (hi-IN, interim text, no auto-submit, error and low-confidence messages).
  - **Layout:** top nav (Console · Track · Bills · Simulator · Customers), status bar (Voice / Parser / Voice output)
    and Reset demo with an inline confirm. Body text 18 px (`html { font-size: 112.5% }`), buttons ≥ 44 px,
    Noto Sans Devanagari for Hindi.
  - **Owner Console `/`:** command box (autofocus, Enter = send, Shift+Enter = new line, IME-safe, never auto-submits,
    cleared on success), mic button, example chips (demo steps 1–4, fill only), Wispr Flow help panel (4 steps,
    "select Hinglish"), Copy words for Wispr Flow Dictionary (clipboard, or a selectable textarea fallback,
    "Copied N words"), clarification view (Hindi question large, option buttons), confirmation card (fields,
    amber corrections, messages with checkboxes → skipMessages, Confirm / Edit / Cancel; Confirm disabled in
    flight), notices for status answers (spoken), blocked commands and noise ("आवाज़ साफ़ नहीं आई" + what was
    heard), alerts list with trip links. Simulator on the right at ≥ 1280 px.
  - **Track `/track`:** six columns (stacked on mobile), truck cards (driver, customer → site, last location, ETA,
    time in stage), timeline panel with events + messages (opens from a card or `?trip=`).
  - **Bills `/bills`:** Approving as Accountant | Owner; draft cards ("DRAFT", tax lines, en-IN money) with Approve,
    Edit (server recalculates), Reject (note); approved bills with invoice number, who/when and a PDF link.
  - **Simulator `/simulator`:** chats grouped by role with unread badges; WhatsApp-style bubbles (business on the
    left, contact on the right); voice-note play buttons; document cards; reply box with mic; hidden, marked area
    for the Phase 6 trip controls.
  - **Customers `/customers`:** customers with sites, reps (Roman + Hindi) and phones; add-customer and add-site forms.
- **Tests:** 287 total (3 new in `customers.test.ts`: add customer + site recognised by the parser, validation,
  dictionary words). Lint, build pass. Also checked by driving the real UI in headless Chrome (puppeteer-core,
  outside the repo): 31 click-through checks passed with no page errors, including Enter/Shift+Enter, chips not
  submitting, card → "haan bhej do", clarification buttons, blocked and noise messages keeping the text, amber
  correction, Edit restoring the text, unticked message skipped, unread badge, voice-note button, simulator reply,
  bill approve button, timeline, and mobile (390 px: no horizontal scroll, Send ≥ 44 px). In Docker with no `.env`,
  all five pages returned 200 with their headings and showed the demo results after steps 1–4 via the API.
- **Check by hand in Chrome** (things a script cannot judge):
  1. Mic: click 🎤, allow the microphone, say "Sharma ji ka order Kolar site sattar mm tees ton" — words appear live,
     nothing is sent until Enter. Deny the mic once to see the permission message.
  2. Wispr Flow: dictate into the command box in Hinglish and in Hindi; text arrives, Enter sends.
  3. Voice output: after "MP 20 3333 pe load karo, Ramesh chalayega" the question is spoken in a Hindi voice; in the
     simulator, ▶ on a driver voice note speaks it; nothing plays by itself.
  4. Copy words for Wispr Flow Dictionary → paste somewhere: one name per line.
  5. Full demo at ≥ 1280 px: Console + Simulator side by side, steps 1–4, then /track and /bills.
  6. Reset demo → Yes, reset: everything clears on all screens within a few seconds.
  7. Phone width (or a real phone on the same network): readable text, big buttons, columns stacked on /track.
- **Known issues:**
  - `/api/bills/{id}/pdf` is still missing (Phase 5): the PDF links and the bill DOCUMENT card 404 until then.
  - Trip controls (next toll, arrive, auto-run), tick logic and driver location replies are Phase 6.
  - Firefox and Safari have no speech recognition: the mic is hidden there (Wispr Flow / typing still work).
  - Unread badges reset on page reload. Weighbridge operator names are Roman only in Hindi messages.
  - The mobile nav scrolls sideways to reach "Customers" on very narrow screens. (Fixed in the UI redesign.)
- **Next step:** Phases 5+6 — bill PDF, print view, e-way bill panel, tracking simulation, tick, missed
  checkpoints, weighbridge three-way flow, delivery.

## UI redesign + Hinglish / हिंदी / English

- **Status:** done (not yet committed)
- **Date:** 2026-11-30 03:20 IST
- **Why:** the Phase 3+4 screens showed every label twice (Hindi · English), had no "what next" guidance, long flat
  lists and developer details on every page. The team chose the options below.
- **Built:**
  - **Languages:** Hinglish (default), हिंदी, English via a header switch; cookie + React context (`lib/i18n/`); every UI
    label and every owner-facing server text in all three (see DECISIONS.md). Contact messages are unchanged.
  - **Design system:** tokens in `app/globals.css`; `components/ui/` — `Plate` (number plate), `StageBadge`/`StepBars`,
    `Icon`, `PageTitle`/`EmptyState`; Mukta + Baloo 2 fonts.
  - **Console:** step strip, command box, "Agla kadam" hint with one tailored example + more examples, confirm card
    redesign (corrections in yellow, message checkboxes, big Confirm), active trucks, alerts, live chats panel.
  - **Chats:** two-pane WhatsApp layout (`components/chat/`), recent first, idle contacts folded by role, example replies.
  - **Trucks (/track):** empty state with a button to the Console; six stage columns in one row on laptops; plates on cards;
    timeline drawer in the UI language.
  - **Bills:** segmented Munim ji / Seth ji switch, draft cards with the e-way note, approved list with plate and PDF link.
  - **Customers:** collapsible customer cards; add-customer / add-site forms folded behind "+" rows.
  - **Header:** brand, tabs, language switch, settings menu (system status + Reset demo); bottom tab bar on phones.
- **Tests:** 289 total (2 new in `flow.test.ts`: Hinglish on cards, questions, notices, noise, status, blocked replies,
  alerts; `AppError.messageHinglish`). Lint and build pass. Screenshots in headless Chrome at 1440 px and 390 px in all
  three languages: no page errors, no horizontal scroll on phones.
- **Known issues:** unchanged from Phases 3+4, except the mobile nav no longer scrolls sideways. Material names
  ("70 mm gitti") stay in Roman letters in Hindi mode.
- **Next step:** Phases 5+6 — bill PDF, print view, e-way bill panel, tracking simulation, tick, missed
  checkpoints, weighbridge three-way flow, delivery.

## Add customers by voice + demo trips + Highway colours

- **Status:** done, committed (121178c)
- **Date:** 2026-11-30 15:10 IST
- **Why:** the team asked for voice to be the main way to add customers/sites (form as fallback, editable after
  dictation), more (but minimal) colour, and mock chats for the demo.
- **Built:**
  - `lib/parser/contacts.ts` + `POST /api/customers/parse`: one sentence → customer or site form fields.
  - `lib/parser/translit.ts`: Roman ⇄ Devanagari names (auto Hindi spelling, editable).
  - Customers screen: "Nayi party ya site jodo" panel — Party/Site switch, 3-step strip (bolo → check → save), command box
    with an example, filled form with Bola / Andaza / missing marks, speak-again merge, manual form link.
  - `lib/trips/demo.ts`: three demo trips with full chat history and two alerts, loaded at first start and on Reset demo.
    Seed: + driver Gopal Meena, + truck MP 04 HE 1122.
  - Highway colours: slate header, amber active-tab marker, tinted card headers, slate headings.
  - Revised after the owner's test: the contact parser works by field label in any order (labels before or after values,
    "nahi" corrections), keeps misheard phones/GSTINs for a red "Check" mark (save blocked until fixed), shows the words it
    could not place, converts mixed-script names, and takes a customer's site names — after saving, one button per site
    opens the site form already filled.
  - Then: on-screen "Say this" sentences covering every field; customer/weighbridge/route fields are dictatable text
    boxes with suggestions (`lib/parser/choice.ts`); clearer browser-mic network error with an on-device fallback;
    Devanagari kanta/route names matched and Devanagari addresses spelled in Roman for the PDF.
  - Then: add customer/site in 10 more Indian languages (`lib/parser/scripts.ts`, `lib/parser/languages.ts`), with a
    language line under the box.
- **Tests:** 353 total (contacts + choice 37 incl. the owner's own Hindi-mode sentence, languages 24, demo 3 incl. the
  section 18 demo on top of the demo trips).
  Lint, typecheck and build pass. Screenshots at 1440 px and 390 px: no page errors, no horizontal scroll.
- **Known issues:** transliteration is a best guess for uncommon names (e.g. "Rakesh" → "रकेश"); edit it on the form.
  Demo trips' toll crossings are written directly (Phase 6 will add the real toll simulation).
- **Next step:** Phases 5+6.

## Part 1 — Bill PDF, print view, e-way bill panel (Phase 5 remainder)

- **Status:** done
- **Date:** 2026-11-30 18:20 IST
- **Built:**
  - `lib/billing/words.ts`: amount in words, Indian system (1922 → "One Thousand Nine Hundred Twenty Two Rupees Only").
  - `lib/billing/eway.ts`: `ewayBillRequired` (> ₹50,000) and `ewayBillFields` (Part A / Part B).
  - `lib/billing/document.ts`: one loader for everything printed on a bill (PDF, print view, e-way panel); Roman-only text.
  - `lib/billing/pdf.ts` + `GET /api/bills/[id]/pdf`: pdfkit A4 invoice with Noto Sans (₹), DRAFT watermark, CGST/SGST or
    IGST, round off, amount in words, signature lines; 404 JSON for unknown ids. `GET /api/bills/[id]/document` (JSON).
  - `/bills/[id]/print`: printable page (app header/tabs hidden on paper), linked from the Bills screen.
  - Bills screen: Print link; e-way bill panel on approved bills over ₹50,000 with copy buttons, the "does not file" and
    "confirm with your accountant" notes.
  - `assets/fonts`: Noto Sans Regular + Bold (static TTF) + OFL.txt; copied into the Docker image by `COPY . .`.
- **Checked:** PDFs for 30 t × ₹61 at Kolar Road (₹1,922, CGST/SGST), the Nagpur site (IGST ₹91.50) and 30 t × ₹1,700
  (₹53,550, e-way panel) opened as images: ₹ sign, numbers and alignment correct. In Docker the PDF embeds Noto Sans.
- **Tests:** 372 total (+17 `lib/billing/__tests__/document.test.ts`).

## Part 2 — Tracking, weighbridge three-way flow, delivery (Phase 6, section 15)

- **Status:** done
- **Date:** 2026-11-30 18:45 IST
- **Built:**
  - Schema v5: `checkpoints` (each dispatched trip's toll points with expected times; Part 3's follow-up columns) and
    `auto_runs`; `weighbridges.operator_name_hi` (+ seed `operatorNameHi`), used in the Hindi arrival message.
  - `lib/trips/tracking.ts`: checkpoints planned on dispatch (dispatch + minutesFromDispatch, DEMO_TIME_SCALE), next toll
    crossing (last location, ETA, TOLL_CROSSED, receiver update; refused when none left / not on the road), driver
    location from a toll or place name, auto-run.
  - `POST /api/trips/[id]/toll`, `/arrive` (allowed with tolls skipped), `/autorun { on }`; `POST /api/tick` runs auto-run
    (`lib/trips/tick.ts`), idempotent.
  - Driver chat: "Sonkatch nikal gaye" / "सोनकच्छ पार हो गए" → LOCATION update for his trip on the road (never DISPATCH);
    the named toll and earlier ones count as crossed; overdue follow-ups cleared; short acknowledgement to the driver.
  - Simulator: "Drive the trucks (demo)" panel — per trip on the road: next toll, arrive, auto-run / stop, toll dots; at the
    weighbridge / weighed: button to open the operator / receiver chat.
  - Demo trips use the real toll crossing and driver location update; trip 2's last toll is due in real minutes.
- **Checked:** Simulator in Chrome (next toll, auto-run, open weighbridge chat), no page errors.
- **Tests:** 383 total (+11 `lib/trips/__tests__/tracking.test.ts`: full flow 30.2 t no alert → delivered, 29.0 t alert
  with both values and 1000 kg, toll refusals, driver location in Roman/Devanagari, auto-run timing and idempotence).

## Part 3 — Missed-checkpoint follow-ups (section 15)

- **Status:** done
- **Date:** 2026-11-30 19:00 IST
- **Built:** `followUpMissedCheckpoints` (lib/trips/tracking.ts), run by `POST /api/tick` after auto-run. For trips on the
  road: toll not crossed 15 demo minutes after its time → driver voice note "रमेश भाई, गाड़ी अभी कहाँ पहुँची?"; no reply
  10 demo minutes later → asked once more; still none 30 demo minutes after the first ask → ONE owner alert with the last
  known location (Owner Console Alerts). A driver location reply clears it. Idempotent (each step stamped on the checkpoint).
- **Tests:** 387 total (+4 `lib/trips/__tests__/checkpoints.test.ts`, controllable clock: exact timing, idempotence,
  single alert, reply clears, next toll restarts, on-time crossing / auto-run / off-road trips are not chased).

## Part 4 — Submission readiness (section 19, Phase 7 essentials)

- **Status:** done
- **Date:** 2026-11-30 19:20 IST
- **Built:** AI parser skipped (team decision): `OPENAI_API_KEY`, `ANTHROPIC_API_KEY` and `PUBLIC_DEMO` removed from
  `.env.example`, `docker-compose.yml`, `lib/config.ts` and the capabilities type; the status menu always says "Parser:
  offline rules". README rewritten per section 19 (run, works without keys, Try it with Wispr Flow, commands, the demo
  script, more voice features, screenshots in `docs/screenshots/`, how it works, developer setup, font licence).
- **Checked:** clean clone from GitHub → `docker compose up --build` with no `.env` → main screen at :3000 (see below).
- **Tests:** 387 total.

## Trip timeline in the selected language

- **Status:** done
- **Date:** 2026-11-30 19:40 IST
- **Why:** the Trucks timeline mixed English event names and Hindi message text whatever the UI language.
- **Built:** every outgoing message template now also returns English and Hinglish (stored in `text_en` /
  `text_hinglish`, already in the schema); English names are passed from the callers (fallback: the Hindi name spelled in
  Roman). The timeline shows each message in the selected language (contacts still receive the Hindi text, as in Chats),
  event labels and actors from translated strings (toll names in Devanagari for हिंदी), and Hindi material / driver /
  receiver / location names on the cards and in the header. Contact replies are shown as typed.
- **Tests:** 387 (tracking test checks English/Hinglish on every outgoing message of a full trip).

## Logo

- **Status:** done
- **Date:** 2026-11-30 19:55 IST
- **Built:** team picked option A of four drafts: an amber location pin holding a slate truck ("kahan?" + "gaadi"), drawn
  as SVG (`components/ui/LogoMark.tsx`, used by `Brand`). Browser tab: `app/icon.svg` plus a 16/32/48 px `app/favicon.ico`
  (replaces the create-next-app icon); phone home screen: `app/apple-icon.png` (180 px, slate background).

## Mic button removed (Wispr Flow only)

- **Status:** done
- **Date:** 2026-11-30 20:05 IST
- **Built:** `CommandBox` has no mic button; under the box a green "To speak, use the Wispr Flow app" panel with the
  steps and wisprflow.ai (one short line in chat replies). Status menu: "Voice: Wispr Flow app". README updated.

## Off-script sentences: never drop data, helpful replies

- **Status:** done
- **Date:** 2026-11-30 20:30 IST
- **Why:** a probe of 39 off-script sentences showed nothing unsafe, but one silent data loss (two materials in one
  order kept only the last) and many bare "couldn't catch that" replies.
- **Built** (`lib/trips/guidance.ts`, wired in `commands.ts`):
  - Two materials in one order sentence → card warning naming the one left out ("say it as its own order"); spoken
    corrections are not counted as a second material.
  - "Gupta Traders ka order …" (not a customer) → "isn't a customer yet — add it on the Customers screen" before
    "which customer?".
  - "help" / "madad" / "What can you do?" / "kaise use karein" → the five example commands, one per line.
  - Not understood → the noise line (section 9.4) plus one example of the command it sounded like (questions → the status
    example; "send … with …" → loading; "rate/bill" → bill; else order + status and "say help").
  - Console notices show extra lines (hint, help list) under the heading.
- **Tests:** 401 (+14 `lib/trips/__tests__/guidance.test.ts`).

## Live link + keep-awake

- **Status:** done
- **Date:** 2026-11-30 21:00 IST
- **Live:** https://gaadi-kahan-hai.onrender.com (Render free plan, Singapore, Docker from `main`; no disk, so each
  restart starts from the fresh demo data). README links it.
- **`.github/workflows/keep-awake.yml`:** GitHub Actions calls `/api/health` every 10 minutes (3 tries, 90 s each) so the
  free service does not sleep; also runnable by hand from the Actions tab. Scheduled runs are best-effort and pause after
  60 days without commits.

## Steel bars and cement

- **Status:** done
- **Date:** 2026-11-30 21:30 IST
- **Why:** the pilot business (and the pitch deck) is steel and cement; the deck's "12 mm sariya" examples did not parse.
- **Built:** sariya 8–25 mm (HSN 7214) and cement (HSN 2523) at GST 18% in the seed; steel/gitti size rules; cement bags
  (50 kg); per-material GST labels on card, Bills, PDF, print; Console example chips for steel and cement; README rows.
- **Tests:** 416 (+15 `lib/parser/__tests__/materials.test.ts`, incl. every deck sentence and the ₹52,000/t bill → ₹6,13,600).

## Wispr Flow text not arriving on Customers

- **Status:** done
- **Date:** 2026-11-30 22:00 IST
- **Cause:** Wispr Flow types where the cursor is; the Customers box was not selected on load (the Console's is), so
  Flow had no field and kept the words in its own window.
- **Fix:** the visible Customers box is selected on load and on the Party/Site switch (computers only); text pasted
  while no field is selected goes into the voice box (Console and Customers), so Cmd+V after Flow always lands; a tip
  under each box says so. Checked in Chrome: focus on load and tab switch, stray paste lands, normal field paste untouched.

