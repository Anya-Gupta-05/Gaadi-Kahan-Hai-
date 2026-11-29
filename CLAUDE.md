# CLAUDE.md — Gaadi Kahan Hai?

Read this whole file before writing code. It is the single source of truth for this project.
If something here conflicts with your assumptions, this file wins. If something is missing,
choose the simplest option that keeps the rules in section 2, and write the decision in
`docs/DECISIONS.md`.

---

## 1. What we are building and why

**Gaadi Kahan Hai?** ("Where is the truck?") is a voice-first dispatch app for small
construction-material businesses in India. It is our entry for the Scaler × Wispr Flow
hackathon "India Runs on Voice", Round 2.

**The brief we must satisfy:** "The main task in your product is done by speaking. Think of
something people in India do today by typing, tapping or filling forms, and make it work by
voice." Build **one core flow that works end to end**, not a full product.

**The real user:** the team captain's father runs a construction-materials business in Madhya
Pradesh (stone aggregate / gitti). Today, for every truck he: writes the order and trip in a
register, fills a bill/challan, types WhatsApp updates to the receiving site, and takes or
makes many calls (100+ a day) with drivers, site representatives and weighbridge operators.

**Our product:** he speaks one sentence per step, in Hindi/Hinglish, and the app creates the
records, the bill, and the messages. Typing and form-filling are replaced by speaking.
Drivers, who often cannot read comfortably, receive instructions as Hindi voice notes.

**Wispr Flow's role:** Wispr Flow is the dictation layer. The owner speaks; the **Wispr Flow
app** (installed on his computer or phone) turns speech into clean text (Hindi, English,
Hinglish, mixed) and types it into our command box; our agent turns that text into actions.
**We do NOT use the Wispr Flow API** (it is invite-only and judges would need a key). The app
needs no integration code: Flow types wherever the cursor is. See section 9.

---

## 2. Hard rules from the judges (the build fails if any is broken)

1. The GitHub repo is public. Judges start the app with **one command**: `docker compose up`.
2. `docker-compose.yml` exposes the app on **port 3000** (`3000:3000`). Opening
   http://localhost:3000 must show **our app's main screen**, never a default/error page.
3. The app must **start and show its main screen with NO secret keys and NO `.env` file**.
   Judges will not add keys. Any feature that needs a key must show a clear "key not set"
   state and fall back to a no-key path (section 10).
4. Provide `.env.example` with placeholder values. The app must start without `.env`.
5. Write substantial original code (300+ lines minimum; we will write far more).
6. Never commit secrets. `.env` is git-ignored. `.env.example` is committed (note: the
   create-next-app `.gitignore` ignores `.env*`; it must contain `!.env.example`).

**Every phase you finish must keep `docker compose up --build` working from a clean clone.**

---

## 3. Current repo state (already done by the team)

**Environment:** Node.js **22 LTS**, pinned in `.nvmrc` and `package.json` `engines`. Exact
package versions are in `package-lock.json` (used by `npm ci`) and summarised in
`requirements.lock` (checked by `npm run lock:check`). Install new packages with exact
versions only (`.npmrc` has `save-exact=true`), then run `npm run lock:write` and commit
`package.json`, `package-lock.json` and `requirements.lock` together.

- Created with `create-next-app@latest`: TypeScript, ESLint, Tailwind, App Router.
- Installed: `better-sqlite3`, `pdfkit`.
- Nothing else yet. Check the installed Next.js version in `package.json` before writing
  config, because config keys differ between versions (see section 13).

Add these dependencies when you need them: `zod`, `@types/better-sqlite3`, `@types/pdfkit`,
`vitest`. Avoid heavy UI libraries; Tailwind is enough. Do not add a database server, an ORM,
an auth library, or a state-management library.

---

## 4. Domain glossary (use these meanings)

| Term | Meaning |
|---|---|
| Gitti | Crushed stone aggregate, sold by size: 10 mm, 20 mm, 40 mm, 70 mm; also "dust" (stone dust) |
| Seth ji | How drivers address the owner |
| Site | A delivery location of a customer. **One customer can have many sites** |
| Receiver representative | The person at a site who receives the truck. All delivery communication goes to them |
| Customer main number | The customer's main contact. Receives **only the approved bill** |
| Dharam kanta / kanta | Weighbridge. In our flow, the weighbridge is **near the delivery site** |
| Weighbridge operator | Weighs the truck at the kanta and reports the net weight |
| Munim / accountant | Prepares and approves bills |
| Nikal gayi / nikal gaya / ravana | "Has left" = dispatched |
| Maal mil gaya | "Goods received" = delivered |
| Bilty / challan | Transport / delivery documents (we generate a bill / delivery challan PDF) |
| E-way bill | GST document for moving goods; required when consignment value exceeds ₹50,000 (GST Rule 138). Part A = goods details, Part B = vehicle number. Filed on ewaybillgst.gov.in, which needs a login with 2FA, so **we do not file it**; we prepare the fields |
| HSN 2517 | HSN code for crushed stone / gravel / aggregates; GST 5% |

**Important:** an "e-challan" from the Road Transport Ministry (Parivahan) is a *traffic fine*,
not a delivery document. Do not build anything called e-challan. Our documents are the
**bill / delivery challan PDF** and the **e-way bill field sheet**.

---

## 5. Users and roles

| Role | How they use the prototype | Language |
|---|---|---|
| Owner (Seth ji) | Speaks commands on the Owner Console; watches the Track screen | Hindi with Malwa accent + English words ("truck", "site", "ton", "bill") |
| Accountant | Approves or edits draft bills on the Bills screen | Hindi/English |
| Driver | Simulated WhatsApp chat; receives Hindi voice notes; replies by voice or text | Hindi (Malwi, Bundeli, Rajasthani accents); low literacy |
| Receiver representative (per site) | Simulated chat; gets order, dispatch, tracking, arrival, weight updates; confirms delivery | Hindi or English |
| Weighbridge operator (near site) | Simulated chat; told a truck is arriving; replies with net weight | Hindi |
| Customer main number | Simulated chat; receives the approved bill only | Hindi/English |

There is **no authentication**. The prototype has a role switcher where needed
(e.g. "Approving as: Accountant | Owner").

---

## 6. The core flow (state machine)

Each order is a **Trip**. Stages, in order:

```
ORDERED → LOADING → BILL_PENDING → BILLED → IN_TRANSIT → AT_WEIGHBRIDGE → WEIGHED → DELIVERED
(any stage before IN_TRANSIT) → CANCELLED
```

| Stage | Entered when | Side effects (messages go through the channel layer, section 11) |
|---|---|---|
| ORDERED | Owner confirms an order card | Receiver rep of that site: order confirmation with material, quantity, expected time |
| LOADING | Owner assigns truck + driver ("MP 20 3333 pe load karo, Ramesh chalayega") | Driver: voice note with loading instruction |
| BILL_PENDING | Owner speaks the bill line ("MP 20 3333, 70 mm, 30 ton, 61 rupaye") | Draft bill appears on Bills screen |
| BILLED | Accountant **or** owner approves the draft | Customer main number: bill message + PDF link. If value > ₹50,000, show the e-way bill panel |
| IN_TRANSIT | Owner says "MP 20 3333 nikal gayi" or clicks Dispatch | Driver: voice note with site address + receiver rep name/phone. Receiver rep: truck number, driver name/phone, ETA |
| (tracking) | Each simulated toll crossing | Update last location + ETA; receiver rep gets a short update |
| AT_WEIGHBRIDGE | Simulated arrival at the weighbridge near the site | **Three-way communication starts:** weighbridge operator ("truck arrived, send net weight"), receiver rep ("truck is at the kanta"), driver ("kanta pe weight karwao") |
| WEIGHED | Operator replies with weight ("MP 20 3333 net 30.2 ton") | Receiver rep + driver get the weight. If it differs from the billed quantity by more than 1%, owner gets an alert with both values |
| DELIVERED | Receiver rep replies "maal mil gaya" (or clicks Confirm) | Owner timeline updated; trip closed |

**Transition rules (enforce in one place, `lib/trips/stateMachine.ts`):**
- Only forward transitions listed above, plus CANCELLED before IN_TRANSIT.
- Dispatch requires an approved bill (stage BILLED). If not approved, reply
  "बिल अभी अप्रूव नहीं हुआ है" / "Bill not approved yet" and do nothing.
- A truck can have only one active (not DELIVERED/CANCELLED) trip. Loading a busy truck
  returns a clear warning naming the existing trip.
- A bill command for a trip that already has an approved bill returns
  "bill already approved; edit it on the Bills screen".
- Every transition writes an Event row (who, what, when, from-stage, to-stage).

**Combined sentences are allowed.** "Sharma ji ki Kolar site, 70 mm 30 ton, MP 20 3333,
Ramesh Yadav" creates the order AND assigns the truck → stage LOADING, after one confirmation.

**Nothing is ever sent or saved without the owner's confirmation** (a confirmation card with
Confirm / Edit / Cancel; voice confirmations also work, section 8.6).

---

## 7. Data model (SQLite via better-sqlite3)

DB file: `data/app.db` (git-ignored). On server start, if the DB is empty, create tables and
load `data/seed.json`. Seeding must be **idempotent**. Provide `POST /api/demo/reset` and a
"Reset demo" button that wipes and reseeds.

Tables (use TEXT ids like `cust_1`; timestamps as ISO strings in UTC):

- **business** (single row): name, gstin, address, state_code ("23" = MP), invoice_prefix,
  phone. Loaded from `data/business.json` (placeholder values; the team will replace).
- **customers**: id, name, aliases (JSON array; Roman + Devanagari spellings), gstin,
  main_phone, default_rep_name, default_rep_phone.
- **sites**: id, customer_id, name, aliases (JSON), address, pin, state_code,
  rep_name, rep_phone (nullable → fall back to customer default rep),
  weighbridge_id, route_id.
- **drivers**: id, name, aliases (JSON), phone.
- **trucks**: id, reg_number (canonical, e.g. "MP20GA3333"), display ("MP 20 GA 3333"),
  rto ("MP20"), last4 ("3333"), default_driver_id (nullable).
- **materials**: id, name ("70 mm gitti"), size_mm (nullable for dust), aliases (JSON),
  hsn ("2517"), gst_rate (5).
- **weighbridges**: id, name, operator_name, operator_phone, near_site_ids (JSON).
- **routes**: id, name, toll_points (JSON array of {name, minutes_from_dispatch}),
  total_minutes.
- **trips**: id, customer_id, site_id, material_id, quantity_tons, expected_at,
  truck_id, driver_id, stage, last_location, eta, weighbridge_weight_tons,
  created_at, updated_at.
- **bills**: id, trip_id, invoice_number, quantity_tons, rate_per_ton, taxable_value,
  cgst, sgst, igst, round_off, total, status (DRAFT | APPROVED | REJECTED),
  approved_by (ACCOUNTANT | OWNER), approved_at, notes.
- **messages**: id, trip_id (nullable), contact_role (DRIVER | RECEIVER_REP | WEIGHBRIDGE |
  CUSTOMER_MAIN | OWNER), contact_id, direction (OUT | IN), text, text_lang (hi | en),
  kind (TEXT | VOICE_NOTE | DOCUMENT), document_url (nullable), created_at.
- **events**: id, trip_id, type, from_stage, to_stage, payload (JSON), actor, created_at.
- **pending_commands**: id, transcript, parsed (JSON), missing_fields (JSON),
  clarification (JSON), status (AWAITING_CLARIFICATION | AWAITING_CONFIRMATION | DONE |
  CANCELLED), created_at. Holds the state between a command and its clarification/confirmation.

Put shared TypeScript types in `lib/types.ts` and zod schemas next to them.

### Seed data (`data/seed.json`) — sample data, clearly fictional

Include deliberate ambiguities so the edge cases can be demoed:
- Customers: **Sharma Constructions** ("Sharma ji", "शर्मा जी") with sites **Kolar Road
  (Bhopal)** and **Hoshangabad Road (Bhopal)** (so "which site?" can be asked);
  **Verma Builders** (Indore) with one site; **Patel Infra** with three sites
  (Bhopal, Sehore, Dewas).
- One site without its own rep (falls back to the customer's default rep).
- Drivers: **Ramesh Yadav**, **Ramesh Patel** (ambiguity), Suresh Kumar, Mahesh Verma.
- Trucks: **MP 20 GA 3333**, **MP 09 HG 3333** (same last four digits, different RTO →
  "3333" alone is ambiguous), MP 09 HG 4521, MP 13 GA 7788.
- Materials: 10 mm, 20 mm, 40 mm, 70 mm gitti, stone dust. All HSN 2517, GST 5%.
- Weighbridges: one near each Bhopal site, one near Indore, one near Sehore/Dewas.
- Routes: from the plant to each site, with 3–4 toll points each and minutes from dispatch
  (e.g. Indore→Bhopal: Dewas, Sonkatch, Ashta, Bhopal bypass). Mark them as sample data.
- Phone numbers must be obviously fake: `+91 90000 000xx`. GSTINs as placeholders
  (e.g. `23AAAAA0000A1Z5`); one customer with a non-MP GSTIN (e.g. state code 27) to test IGST.
- Aliases in **both Roman and Devanagari** for every customer, site, driver and material.
  This removes the need for a transliteration library (section 8.3).

Also create `data/owner-style.json`: 10–15 example messages in the owner's tone (placeholder
text in a warm, direct Hindi style, e.g. "Ramesh bhai, ..."). The team will replace these with
real messages. Message templates and the AI parser use them for tone.

---

## 8. Understanding speech: the command parser (the most important module)

Input: a transcript string (from the Wispr Flow app typing into the command box, browser
speech recognition, or plain typing). It may be Roman Hinglish, Devanagari Hindi, English, or mixed in
one sentence, and may contain corrections and filler.

Output (zod-validated):
```ts
type ParsedCommand = {
  intent: 'CREATE_ORDER' | 'ASSIGN_TRUCK' | 'CREATE_BILL' | 'APPROVE_BILL' | 'DISPATCH'
        | 'STATUS_QUERY' | 'REPORT_WEIGHT' | 'CONFIRM_DELIVERY' | 'CONFIRM' | 'CANCEL'
        | 'CLARIFICATION_ANSWER' | 'UNKNOWN';
  fields: {
    customerId?: string; siteId?: string; materialId?: string;
    quantityTons?: number; ratePerTon?: number; expectedAt?: string;
    truckId?: string; driverId?: string; weightTons?: number;
  };
  candidates?: Record<string, string[]>; // ambiguous matches, e.g. { driverId: ['drv_1','drv_2'] }
  missing: string[];                      // required fields not found
  confidence: number;                     // 0..1
  heard: string;                          // normalised transcript shown to the user
};
```

Two implementations behind one interface `parseCommand(text, context)`:
1. **Rule parser** (`lib/parser/rules.ts`): always available, no key. **Must handle every
   example in section 8.7.** This is what judges will run.
2. **AI parser** (`lib/parser/llm.ts`): used only when an AI key is set (section 10). It returns
   the same JSON. Its output is **never trusted directly**: validate with zod, then re-resolve
   every name/number against the database; if validation fails, fall back to the rule parser.
   Temperature 0. Put the seed names and aliases in the prompt.

### 8.1 Normalisation (do this first, in `lib/parser/normalize.ts`)
- Unicode **NFC** normalisation (Devanagari nukta letters like ड़/ढ़ can arrive composed or
  decomposed; without NFC, string matching silently fails).
- Convert Devanagari digits ०–९ to 0–9.
- Lowercase Roman text; strip punctuation except `.` inside numbers; collapse spaces.
- Remove filler: "um", "uh", "matlab", "haan toh", "acha", "वो", "अरे".
- Remove honorific suffixes when matching names: "ji", "जी", "bhai", "भाई", "sahab", "साहब".

### 8.2 Numbers (in `lib/parser/numbers.ts`)
- Digits, decimals ("30.2"), and Indian formatting ("1,00,000").
- **Hindi number words 0–100 in Roman and Devanagari, with spelling variants**, because
  Wispr/browser STT may write numbers as words. Irregular forms matter: ikkis 21, baais 22,
  teis 23, chaubis 24, pachchis 25, chhabbis 26, sattais 27, atthais 28, untis 29, tees 30,
  battis 32, chalis 40, pachas 50, saath 60, **iksath 61** (also iksaath, ikshath, इकसठ),
  sattar 70, assi 80, nabbe 90, sau 100. Use fuzzy matching (edit distance ≤ 1) for number words.
- Fractions: "saade/saadhe X" = X + 0.5, "sawa X" = X + 0.25, "paune X" = X − 0.25,
  "dedh" = 1.5, "dhai" = 2.5.
- English number words, and digit-by-digit speech for truck numbers: "teen teen teen teen",
  "three three three three", **"double three double three"**, "triple three three" = 3333.
- **Corrections: the last value wins.** "30 ton, nahi nahi, 32 ton" → 32.
  "rate 60... sorry 61" → 61. Correction markers: nahi, नहीं, no, sorry, matlab, I mean.

### 8.3 Entity resolution (in `lib/parser/entities.ts`)
- Match customers, sites, drivers and materials against their **alias lists** (Roman +
  Devanagari) using normalised exact match first, then fuzzy match (Jaro-Winkler ≥ 0.88 or
  edit distance ≤ 2 for words longer than 4 letters).
- **Truck numbers:** canonical form strips spaces/dashes and uppercases. Indian format is
  state(2) + RTO(2) + series(0–3 letters) + number(1–4 digits). People often skip the series
  letters ("MP 20 3333" for MP 20 GA 3333). Match on full canonical form, then RTO + last4,
  then last4 alone. "एमपी" / "em pee" = "MP". If more than one truck matches → ambiguity.
- **Material:** "70 mm", "sattar mm", "70 एमएम", "70 wali", "sattar ki gitti", "dust", "डस्ट".
- **Quantity:** number followed by ton / tonne / tan / टन / MT. "quintal"/"क्विंटल" → divide
  by 10. Assume tons if a bare number appears right after the material.
- **Rate:** number near rupaye / rupees / rs / ₹ / रुपये / रूपए / "ka rate" / "per ton" /
  "ton ke". **Rate is per ton by default.**
- **Time words:** aaj/आज = today, **kal/कल in an order = tomorrow** (kal is ambiguous in Hindi;
  for orders it means the future), parso/परसों = day after tomorrow. subah 09:00,
  dopahar 13:00, shaam 18:00, raat 21:00. All times in **Asia/Kolkata**.

### 8.4 Intent keywords (Roman + Devanagari; extend as needed)
| Intent | Signals |
|---|---|
| CREATE_ORDER | order, आर्डर, ऑर्डर, chahiye, चाहिए, bhejna hai, "ka order", plus customer/site/material/quantity |
| ASSIGN_TRUCK | load karo, लोड, load kar do, chalayega, चलाएगा, "pe daalo", truck number + driver |
| CREATE_BILL | bill, बिल, rate, rupaye, ₹, plus truck number and quantity |
| APPROVE_BILL | approve, अप्रूव, pass karo, बिल पास |
| DISPATCH | nikal gayi, nikal gaya, निकल गई, ravana, रवाना, dispatch, chal di, chali gayi |
| STATUS_QUERY | kahan hai, कहाँ है, kidhar, status, kab pahunchegi, कब पहुंचेगी |
| REPORT_WEIGHT | net, weight, वज़न, kanta, कांटा, plus truck + number + ton (usually from the weighbridge chat) |
| CONFIRM_DELIVERY | maal mil gaya, माल मिल गया, unload ho gaya, pahunch gaya maal (usually from the receiver chat) |
| CONFIRM | haan, ha, हाँ, theek hai, ठीक है, bhej do, भेज दो, ok, confirm, kar do |
| CANCEL | cancel, rehne do, रहने दो, mat karo, रद्द, nahi chahiye |

If several intents match, prefer the one with the most supporting fields. If an order sentence
also contains a truck and driver, run CREATE_ORDER then ASSIGN_TRUCK in one confirmation.

### 8.5 Clarifications (one question at a time)
- **Ambiguous driver:** "रमेश यादव या रमेश पटेल?" → answers like "Yadav", "Yadav wala",
  "pehla"/"पहला" (first), "doosra"/"दूसरा" (second) resolve it.
- **Customer with several sites and no site named:** list the sites and ask "कौन सी साइट?"
- **Ambiguous truck** ("3333" matches two trucks): ask with the full numbers.
- **Missing required fields:** ask in this priority: customer → site → material → quantity →
  (for bills) rate → (for loading) truck → driver.
- **ASSIGN_TRUCK without a customer:** if exactly one trip is in ORDERED, attach to it;
  if several, ask "किस ऑर्डर के लिए?" listing customer + site.
- The next utterance is first tried as an answer to the pending question
  (`pending_commands`). "cancel"/"rehne do" cancels the pending command.
- Speak the question aloud (browser TTS, section 9.3) and show it as text.

### 8.6 Confirmation
- Every completed parse produces a **confirmation card** listing all fields with corrected names
  ("you said 'Rames' → Ramesh Yadav"), the messages that will be sent and to whom (each with a
  checkbox, so the owner can skip one), and Confirm / Edit / Cancel.
- Voice confirmation: a CONFIRM utterance confirms the pending card. Partial: "receiver ko mat
  bhejo" unticks the receiver message.

### 8.7 Required examples (put them all in `lib/parser/__tests__/rules.test.ts` with vitest)
Each must parse to the expected intent and fields with the seed data. Add more as you go.

1. `Sharma ji ka order, Kolar wali site, 70 mm gitti 30 ton, kal subah tak` → CREATE_ORDER
2. `शर्मा जी का ऑर्डर, कोलार साइट, सत्तर एमएम तीस टन, कल सुबह तक` → same as 1
3. `Sharma ji ko 40 mm 25 ton chahiye` → CREATE_ORDER, missing/candidate site (two sites)
4. `Verma builders ka order 20 mm saade 18 ton` → CREATE_ORDER, quantity 18.5, site auto (only one)
5. `MP 20 3333 pe load karo, Ramesh Yadav chalayega` → ASSIGN_TRUCK
6. `MP 20 3333 pe load karo, Ramesh chalayega` → ASSIGN_TRUCK with driver candidates (two Rameshes)
7. `3333 load karo` → ASSIGN_TRUCK with truck candidates (two trucks)
8. `MP 20 3333, 70 mm, 30 ton, 61 rupaye` → CREATE_BILL, rate 61
9. `MP 20 3333 sattar mm tees ton iksath rupaye ton` → same as 8 (number words)
10. `एमपी 20 3333 सत्तर एमएम तीस टन इकसठ रुपये` → same as 8 (Devanagari)
11. `MP 20 3333 30 ton nahi nahi 32 ton, rate 61` → CREATE_BILL, quantity 32
12. `double three double three ka bill 30 ton 61` → CREATE_BILL, truck candidates (two 3333s)
13. `MP 20 3333 nikal gayi` → DISPATCH
14. `एमपी 20 3333 रवाना हो गई` → DISPATCH
15. `Ramesh Yadav ki gaadi kahan hai` → STATUS_QUERY
16. `MP 20 3333 kab pahunchegi` → STATUS_QUERY
17. `MP 20 3333 net 30.2 ton` (weighbridge chat) → REPORT_WEIGHT 30.2
18. `गाड़ी नंबर 3333 का वज़न तीस टन दो सौ किलो` → REPORT_WEIGHT 30.2 (kilo → tons)
19. `maal mil gaya` (receiver chat, one active trip at that site) → CONFIRM_DELIVERY
20. `haan bhej do` with a pending card → CONFIRM
21. `rehne do` with a pending card → CANCEL
22. `Yadav wala` while the driver question is pending → CLARIFICATION_ANSWER driverId=Ramesh Yadav
23. `umm haan toh Sharma ji ka order... matlab Hoshangabad road wali site 10 mm 12 ton` → CREATE_ORDER with filler removed
24. `Patel Infra Sehore site dust 15 ton, MP 13 GA 7788, Suresh` → CREATE_ORDER + ASSIGN_TRUCK (combined)
25. `` (empty) or `ok` with nothing pending → UNKNOWN, no action

---

## 9. Voice input and output (Wispr Flow app, no API)

**No speech-to-text API is used anywhere.** There is no `/api/transcribe`, no audio upload,
no audio conversion, and no speech key. Speech becomes text in one of two ways, both in the
browser/device, and the text goes to `/api/command` exactly like typed text.

### 9.1 Path A — Wispr Flow app dictation (primary; this is how we demo)
- The Owner Console has a large **command box** (textarea) with autofocus. The owner clicks or
  taps into it and dictates with the **Wispr Flow app** (Mac, Windows, iPhone, Android). Flow
  types the polished transcript wherever the cursor is.
- **Do not auto-submit on input.** Flow may insert text in one go or in chunks, and the owner
  may want to check it. Submit on Enter (Shift+Enter = new line) or the "भेजें / Send" button.
- Label: "बोलिए या लिखिए — Speak with Wispr Flow, or type".
- Flow output can be Roman Hinglish (when the user selects Hinglish in Flow), Devanagari Hindi
  (when Hindi is selected), or English, with punctuation and capitals. Flow also applies
  spoken corrections itself ("30 ton, no, 32" may already arrive as "32 ton"). The parser must
  handle all of these (section 8); never depend on a particular script.
- The same box exists in every simulator chat, so replies (driver, receiver, weighbridge) can
  also be dictated with Flow.
- **"Speak with Wispr Flow" help panel** (a collapsible card next to the command box, and the
  same text in the README):
  1. Install Wispr Flow from wisprflow.ai (Mac, Windows, iPhone, Android).
  2. In Flow's language settings, select **Hinglish** for mixed Hindi-English in Roman letters
     (Flow does not auto-detect Hinglish; choosing Hindi + English does not give Roman Hindi),
     or **Hindi** for Devanagari. Both work with this app.
  3. Click or tap in the command box, start Flow (desktop: its shortcut; Android: the floating
     bubble; iPhone: the Flow keyboard), speak, then press Enter.
  4. Optional, desktop: add our names to Flow's personal Dictionary for better accuracy. Use the
     **"Copy words for Wispr Flow Dictionary"** button.
- **"Copy words for Wispr Flow Dictionary" button:** copies a newline-separated list of all
  customer, site, driver, material and toll point names and truck numbers from the database.
  This is our only Flow-specific feature and it improves recognition of the words that matter.
- Judges without Wispr Flow can type, use the example-command chips, or use Path B.

### 9.2 Path B — browser speech recognition (fallback, no key)
- A mic button uses the browser **Web Speech API** (`webkitSpeechRecognition`,
  `lang = 'hi-IN'`, interim results shown live in the command box). It works in Chrome and Edge;
  in other browsers hide the mic and show "Voice input here works in Chrome; or use the Wispr
  Flow app with the command box".
- The recognised text is placed in the command box for the user to check, then submitted the
  same way (Enter / Send). Do not auto-submit.
- If the result's confidence is below 0.5, keep the text in the box and show
  "क्या आपने यह कहा? / Did you mean this?" above it.
- Chrome's speech recognition needs an internet connection and microphone permission; handle
  "not-allowed" and "network" errors with a clear message and keep the text box usable.

### 9.3 Voice output (no key)
- Use the browser `speechSynthesis` with a `hi-IN` voice if available (fallback: any voice,
  plus visible text).
- **Write Hindi messages that will be spoken in Devanagari script.** Hindi TTS voices read
  Devanagari naturally but read Roman-script Hindi with English pronunciation.
- Driver messages are shown in the simulator as **voice-note bubbles** with a play button
  (speaks the text) and the text underneath.

### 9.4 Noise and failure rules (show these in the demo)
- Empty text, text with fewer than 2 meaningful words, garbled text (mostly non-words), or text
  with no recognised entity and no pending question → **no action**; reply
  "आवाज़ साफ़ नहीं आई, एक बार फिर बोलिए" and show what was heard.
- Never guess on low confidence; ask.
- Always show the corrected entity names on the card.

---

## 10. Working without keys (judges' machines)

**The whole product works with no keys at all.** The only optional key is for the AI parser,
which is an extra, not a requirement.

| Feature | How it works (no key) | Optional extra |
|---|---|---|
| Speech → text | Wispr Flow app types into the command box; browser speech recognition as fallback | none (no speech API is used) |
| Text → actions | Rule parser (section 8) | `ANTHROPIC_API_KEY` or `OPENAI_API_KEY` → AI parser, validated, with rule-parser fallback |
| Voice notes | Browser speechSynthesis | none |
| WhatsApp | Simulated chats | (future) WhatsApp Business API adapter |
| PDF, tracking, weighbridge | Built in | none |

- `.env.example`:
  ```
  # Optional. The app works fully without any of these.
  OPENAI_API_KEY=
  ANTHROPIC_API_KEY=
  PUBLIC_DEMO=false
  DEMO_TIME_SCALE=60
  ```
- A small status bar shows: "Voice: Wispr Flow app / browser", "Parser: offline rules" (or
  "AI + rules" when a key is set), "Voice output: browser".
- `PUBLIC_DEMO=true` (for the hosted live link) disables paid AI calls or rate-limits them
  (e.g. 20 requests per IP per hour, in memory) so strangers cannot run up costs.

---

## 11. Messaging layer (simulated WhatsApp)

- Interface `MessageChannel { send(msg): Promise<void> }` in `lib/channels/`.
  `SimulatedChannel` writes to the `messages` table. Leave a stub `WhatsAppChannel` with a
  comment explaining it would use the WhatsApp Business API; do not implement it.
- Templates live in `lib/channels/templates.ts`, in the owner's tone (use
  `data/owner-style.json` examples). Hindi templates in Devanagari. Examples:
  - Driver, loading: "रमेश भाई, MP 20 GA 3333 पर 70 mm गिट्टी 30 टन लोड करवाओ।"
  - Driver, dispatch: "रमेश भाई, माल शर्मा जी की कोलार रोड साइट पर देना है। वहाँ {rep_name} जी मिलेंगे, नंबर {rep_phone}।"
  - Receiver rep, dispatch: "नमस्ते {rep_name} जी, गाड़ी MP 20 GA 3333 निकल गई है। ड्राइवर रमेश यादव ({phone})। पहुँचने का समय लगभग {eta}।"
  - Receiver rep, toll update: "गाड़ी MP 20 GA 3333 सोनकच्छ टोल पार कर गई है। ETA {eta}।"
  - Weighbridge, arrival: "MP 20 GA 3333 कांटे पर पहुँच गई है। नेट वज़न भेज दीजिए।"
  - Customer main, bill: "नमस्ते, बिल नंबर {invoice} — ₹{total}। बिल संलग्न है।" + DOCUMENT bubble with the PDF link.
- Alerts to the owner (OWNER role messages) appear in the Owner Console "Alerts" list:
  weight mismatch, missed checkpoint, dispatch blocked, delivery confirmed.

---

## 12. Bills, PDF and e-way bill fields

### 12.1 Calculation (`lib/billing/calc.ts`, unit-tested)
- `taxable = quantity_tons × rate_per_ton`.
- GST 5% (HSN 2517). **Intra-state** (business state_code == place of supply state, i.e. the
  site's state / customer GSTIN's first two digits): CGST 2.5% + SGST 2.5%. **Inter-state:**
  IGST 5%.
- Round each tax to 2 decimals; total rounded to the nearest rupee with a "Round off" line.
- Amount in words using the **Indian system** (thousand, lakh, crore).
- Invoice numbers: `{prefix}/{FY}/{0001}` where FY runs April–March (e.g. `GKH/2026-27/0001`),
  sequential, never reused.
- Format money with `en-IN` grouping (₹1,00,000.00).
- Example to test: 30 t × ₹61 = ₹1,830.00 taxable; CGST ₹45.75; SGST ₹45.75; total ₹1,921.50
  → round off +₹0.50 → ₹1,922.

### 12.2 Approval
- Bills screen lists DRAFT bills. "Approving as: Accountant | Owner". Approve, Edit
  (quantity, rate → recalculate), Reject (with note; trip goes back to LOADING).
- Approval sets stage BILLED, records approved_by/approved_at, sends the customer-main message.

### 12.3 PDF (`/api/bills/[id]/pdf`, pdfkit)
- **English/Roman text only in the PDF.** pdfkit does not shape complex scripts, so Devanagari
  conjuncts and vowel signs render broken. Hindi stays in messages, not in the PDF.
- The built-in Helvetica font has no ₹ glyph. Bundle **Noto Sans** (OFL licence) in
  `assets/fonts/` and register it, or print "Rs." instead.
- Content: business details and GSTIN, "Tax Invoice / Delivery Challan", invoice number and
  date, customer name and GSTIN, site address and PIN, vehicle number, driver, material,
  HSN 2517, quantity, rate, taxable value, CGST/SGST or IGST, round off, total, amount in words.
- Also offer a printable HTML view (`/bills/[id]/print`) as a fallback.

### 12.4 E-way bill panel
- Show when total > ₹50,000 (treat the invoice total including GST as the consignment value;
  add a note "confirm with your accountant").
- Fields with copy buttons — Part A: supplier GSTIN, recipient GSTIN, place of delivery (PIN),
  document type (Tax Invoice), document number and date, value, HSN 2517, reason (Supply);
  Part B: vehicle number.
- Text: "File on ewaybillgst.gov.in — this app prepares the details; it does not file."

---

## 13. Technical decisions and known pitfalls

- **One service, one port.** Next.js App Router for pages and API routes. SQLite file DB.
- Route handlers that use better-sqlite3 or pdfkit: `export const runtime = 'nodejs'`.
- Pages that read the DB: `export const dynamic = 'force-dynamic'`, so `next build` inside
  Docker never tries to read the DB at build time.
- **Native/asset packages and the bundler:** add `better-sqlite3` and `pdfkit` to the server
  external packages list in `next.config` (`serverExternalPackages` in Next 15+;
  `experimental.serverComponentsExternalPackages` in Next 14). Without this, pdfkit fails to
  find its font files (ENOENT .afm) and better-sqlite3 fails to load.
- DB access through one module (`lib/db/index.ts`) with a singleton stored on `globalThis`, so
  dev hot-reload does not open many connections.
- **No background timers.** Time-based logic (missed checkpoints, ETAs) is evaluated lazily by
  `POST /api/tick`, which the UI calls while polling. This avoids duplicate intervals in dev
  and works the same in Docker.
- **Live updates by polling** every 2–3 seconds (`/api/state` returns trips, alerts, messages
  since a timestamp). No websockets.
- **Time zone:** store UTC; display with `Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata' })`.
  Docker containers default to UTC.
- **Demo time:** `DEMO_TIME_SCALE` (default 60) means 1 real second = 1 demo minute for ETAs and
  checkpoint deadlines, so tracking can be shown inside a 3-minute video.
- **Microphone access** needs a secure context: localhost is fine; the live link must be HTTPS.
- React escapes text by default; never use `dangerouslySetInnerHTML` for user text.
- Docker:
  - `Dockerfile` on `node:22-slim` (must match `.nvmrc`; Node 20 is end-of-life): `npm ci`, `npm run build`, `EXPOSE 3000`,
    start with `next start -H 0.0.0.0 -p 3000`.
  - If better-sqlite3's prebuilt binary download fails in Docker, install
    `python3 make g++` in the image as a fallback.
  - `docker-compose.yml`: `ports: ["3000:3000"]`, environment variables with empty defaults
    (`OPENAI_API_KEY=${OPENAI_API_KEY:-}`, `ANTHROPIC_API_KEY=${ANTHROPIC_API_KEY:-}`,
    `PUBLIC_DEMO=${PUBLIC_DEMO:-false}`, `DEMO_TIME_SCALE=${DEMO_TIME_SCALE:-60}`),
    `TZ=Asia/Kolkata`. No `env_file` that would fail when `.env` is missing.
  - Add a `.dockerignore` (node_modules, .next, data/app.db, .env).

---

## 14. Screens (mobile-first, large fonts, Hindi + English labels)

1. **Owner Console `/`** — the main screen judges see first.
   - Status bar (capabilities, section 10) and "Reset demo".
   - Big command box for Wispr Flow dictation (Path A) + mic button for browser speech (Path B).
   - "Speak with Wispr Flow" help panel and the "Copy words for Wispr Flow Dictionary" button.
   - Pending card area (clarification question or confirmation card).
   - Three example commands as tappable chips (they fill the box), so judges can try instantly.
   - Alerts list.
2. **Track `/track`** — columns by stage: Order, Loading, Billing, In transit, At site
   (weighbridge), Delivered. Each truck card: truck number, driver, customer → site, last
   location, ETA. Click → timeline of events and messages for that trip.
3. **Bills `/bills`** — role switcher, draft bills with Approve / Edit / Reject, approved bills
   with PDF link, e-way bill panel when needed.
4. **Simulator `/simulator`** — WhatsApp-style chat list grouped by role: drivers, receiver reps
   (per site), weighbridge operators, customer main numbers. Each chat can reply by text or mic
   (replies go through the same parser with that chat's context). Controls per in-transit trip:
   "Simulate next toll crossing", "Arrive at weighbridge", and "Auto-run trip" (crossings at
   their scheduled demo times).
5. **Customers `/customers`** — list of customers with their sites and contacts; simple
   add customer / add site forms.

On wide screens, show the Owner Console and the Simulator side by side (useful for the demo
video). Keep a simple top navigation.

---

## 15. Tracking, weighbridge and checkpoints

- On dispatch, compute an expected time for each toll point on the site's route:
  `dispatch_time + minutes_from_dispatch` (scaled by DEMO_TIME_SCALE).
- "Simulate next toll crossing" records the crossing, updates last_location and ETA, and
  messages the receiver rep.
- **Missed checkpoint** (evaluated in `/api/tick`): if a toll's expected time + 15 demo minutes
  has passed without a crossing → message the driver "रमेश भाई, गाड़ी अभी कहाँ पहुँची?";
  if no reply in 10 demo minutes → ask once more; if still none after 30 demo minutes → **one**
  alert to the owner with the last known location. Never repeat the owner alert for the same
  checkpoint.
- A driver reply in the simulator like "Sonkatch nikal gaye" updates last_location and clears
  the missed-checkpoint state.
- After the last toll, "Arrive at weighbridge" → AT_WEIGHBRIDGE and the three-way messages.
- Weight reported (by the operator chat or typed) → WEIGHED; compare with billed quantity;
  more than 1% difference → owner alert with both numbers and the difference in kg.
- Receiver "maal mil gaya" → DELIVERED.

---

## 16. API routes (all JSON; validate input with zod; return `{ ok, data | error }`)

| Route | Purpose |
|---|---|
| `POST /api/command` | Body `{ text, source: 'OWNER' \| chat context }`. Parse → returns a pending card or a clarification question. Never executes side effects by itself |
| `POST /api/command/[id]/confirm` | Body `{ skipMessages?: string[] }`. Executes the confirmed command |
| `POST /api/command/[id]/cancel` | Cancels a pending command |
| `GET /api/dictionary-words` | Newline-separated names and truck numbers for the Wispr Flow Dictionary button |
| `GET /api/state?since=` | Trips, alerts, messages, capabilities for polling |
| `POST /api/tick` | Evaluates time-based rules |
| `POST /api/bills/[id]/approve` · `/edit` · `/reject` | Bill actions |
| `GET /api/bills/[id]/pdf` | PDF |
| `POST /api/trips/[id]/dispatch` · `/toll` · `/arrive` | Button equivalents of voice actions |
| `POST /api/simulator/reply` | Body `{ contactRole, contactId, text }` → parsed in that chat's context |
| `GET/POST /api/customers`, `/api/sites` | Customer management |
| `POST /api/demo/reset` | Reseed |
| `GET /api/health` | `{ ok: true }` |

---

## 17. Build order (work in phases; commit after each; keep Docker working)

**Team of two, split by folder to avoid conflicts:**
- **Person A** owns `lib/types.ts`, `lib/db`, `lib/parser`, `lib/trips`, `lib/channels`,
  `lib/voice`, `lib/tracking`, and `app/api/*`. Phases 0, 1, 2, 4, 6.
- **Person B** owns `lib/billing`, `lib/pdf`, `assets/fonts`, the pages and components in `app/`
  (except `app/api`). Phases 5 and 3.
- Each person works on their own branch and merges to `main` through pull requests. Changes to
  `lib/types.ts` are made only by Person A; Person B requests them.

- **Phase 0 — Foundation:** next.config externals, Dockerfile, docker-compose.yml,
  .dockerignore, .env.example, `.gitignore` fix (`!.env.example`), `lib/types.ts`, DB module,
  schema, seed files, `/api/health`, a placeholder Owner Console. Verify `docker compose up --build`.
- **Phase 1 — Parser:** normalize, numbers, entities, intents, clarifications. All section 8.7
  tests pass (`npm test`).
- **Phase 2 — Core logic:** state machine, pending commands, `/api/command` + confirm/cancel,
  messaging layer + templates, `/api/state`, events.
- **Phase 3 — Screens:** Owner Console, Track, Bills, Simulator, Customers, polling.
- **Phase 4 — Voice:** command-box flow for Wispr Flow dictation (Enter to send, no
  auto-submit), "Speak with Wispr Flow" help panel, "Copy words for Wispr Flow Dictionary"
  button + `/api/dictionary-words`, browser speech recognition fallback, browser TTS for voice
  notes and spoken clarification questions, noise rules.
- **Phase 5 — Billing:** calculation + tests, approval, PDF, print view, e-way bill panel.
- **Phase 6 — Tracking:** routes, toll simulation, tick, missed checkpoints, weighbridge,
  weight mismatch, delivery.
- **Phase 7 — Optional AI parser + polish:** LLM parser with validation and fallback,
  PUBLIC_DEMO limits, README, final clean-clone Docker check.

After each phase: run `npm run lint`, `npm test`, `npm run build`, and (at least at phases 0,
3 and 7) `docker compose up --build`. Fix all failures before moving on. Keep commits small
with clear messages.

---

## 18. Acceptance demo (the 3-minute video follows this script; it must all work without keys)

In the video, every owner command is dictated with the **Wispr Flow app** into the command box
(show Flow's on-screen indicator while speaking). Judges reproduce the same flow by typing,
using the example chips, browser speech, or their own Wispr Flow install.

1. Owner dictates: "Sharma ji ka order, Kolar wali site, 70 mm gitti 30 ton, kal subah tak"
   → card → "haan" → receiver rep gets the order message.
2. "MP 20 3333 pe load karo, Ramesh chalayega" → "रमेश यादव या रमेश पटेल?" → "Yadav wala" →
   card → confirm → driver voice note plays.
3. "MP 20 3333, 70 mm, 30 ton, 61 rupaye" → draft bill → accountant approves → customer main
   number gets bill + PDF.
4. "MP 20 3333 nikal gayi" → driver and receiver rep messages.
5. Two toll crossings → receiver updates, Track screen moves.
6. Arrive at weighbridge → three-way messages → operator "net 30.2 ton" → within 1%, no alert
   (repeat with 29.0 to show the mismatch alert).
7. Receiver "maal mil gaya" → DELIVERED on the Track screen.
8. Noise case: empty/garbled input → "आवाज़ साफ़ नहीं आई…", nothing sent.

---

## 19. README (write in Phase 7)

One-line description; `docker compose up --build`; open http://localhost:3000;
"**Works fully without any API keys**"; a "**Try it with Wispr Flow**" section with the same
four steps as the in-app help panel (install, choose Hinglish or Hindi, click the command box
and speak, optionally paste our word list into Flow's Dictionary); the example commands to try
by voice or typing; the demo script from section 18; the optional AI key; screenshots; a link
to the demo video.

## 20. Do not

- Do not require any key or `.env` to start. Do not crash on missing keys.
- Do not call the Wispr Flow API or any speech-to-text API. Do not record or upload audio.
- Do not call paid APIs without a key, or from the browser with a key.
- Do not send real WhatsApp messages or SMS.
- Do not file e-way bills or build an "e-challan" (traffic fine) feature.
- Do not put Devanagari text in the PDF.
- Do not auto-execute any command without confirmation.
- Do not use background timers, websockets, auth, an ORM or a separate database server.
- Do not trust AI parser output without validation against the database.
