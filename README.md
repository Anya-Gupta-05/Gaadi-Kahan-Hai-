# Gaadi Kahan Hai? — "Where is the truck?"

Voice-first dispatch for small construction-material businesses in India — steel bars (sariya), cement and
stone aggregate (gitti). The owner speaks one
sentence per step — in Hindi, Hinglish or English, dictated with the **Wispr Flow** app — and the app
creates the order, assigns the truck, prepares the GST bill, sends every WhatsApp-style update and
tracks the truck to the weighbridge. Typing, registers and 100 phone calls a day become speaking.

Built for the Scaler × Wispr Flow hackathon "India Runs on Voice".

**Live demo: https://gaadi-kahan-hai.onrender.com** (free hosting: if it has been idle, the first visit can take
up to a minute to wake up. Everyone shares one demo — press **Reset demo** in the gear menu to start fresh.)

**Works fully without any API keys.** No `.env` file, no keys, no speech API: Wispr Flow turns
speech into text on the device, and an offline rule parser turns the text into actions.

![Owner Console](docs/screenshots/console.png)

## Run it

```bash
docker compose up --build
```

Open **http://localhost:3000**. That's all — the app starts with sample data (customers, sites,
trucks, drivers) and three demo trips already on the road, so every screen has something to show.
**Reset demo** (gear menu, top right) brings it back to this state at any time.

## Try it with Wispr Flow

1. Install Wispr Flow from [wisprflow.ai](https://wisprflow.ai) (Mac, Windows, iPhone, Android).
2. In Flow's language settings, select **Hinglish** for Hindi in Roman letters, or **Hindi** for
   Devanagari. Both work. (Flow does not auto-detect Hinglish; choosing Hindi + English does not
   give Roman Hindi.)
3. Click or tap in the command box, start Flow (desktop: its shortcut; Android: the floating bubble;
   iPhone: the Flow keyboard), speak, then press **Enter**. Nothing is sent until you confirm.
4. Optional, desktop: add our names to Flow's personal Dictionary — the
   **"Copy words for Wispr Flow Dictionary"** button on the Console copies them.

No Wispr Flow? Type the same sentences or tap the example chips. Every box says how to speak with
Flow; there is no in-app mic button (speaking is done with the Wispr Flow app).

## Commands to try (speak or type on the Console)

| Step | Say | What happens |
|---|---|---|
| Order | `Sharma ji ka order, Kolar wali site, 70 mm gitti 30 ton, kal subah tak` | Confirmation card → "haan" → the site's receiver gets the order |
| Load | `MP 20 3333 pe load karo, Ramesh chalayega` | "रमेश यादव या रमेश पटेल?" → `Yadav wala` → driver gets a Hindi voice note |
| Bill | `MP 20 3333, 70 mm, 30 ton, 61 rupaye` | Draft bill (₹1,830 + GST = ₹1,922) on the Bills screen |
| Dispatch | `MP 20 3333 nikal gayi` | Driver and receiver get the trip details (refused until the bill is approved) |
| Status | `Ramesh Yadav ki gaadi kahan hai` | Where the truck is and its ETA |
| Combined | `Patel Infra Sehore site dust 15 ton, MP 13 GA 7788, Suresh` | Order + truck in one card |
| Steel | `Sharma ji ka order, Kolar wali site, 12 mm sariya 10 ton, kal subah tak` | Steel bars (HSN 7214, GST 18%); a bill like `MP 20 3333, 12 mm sariya, 10 ton, 52 hazaar rupaye` → ₹6,13,600 with an e-way bill panel |
| Cement | `Patel Infra Dewas site, cement 200 bori` | Cement in 50 kg bags → 10 t (HSN 2523, GST 18%) |
| Hindi | `शर्मा जी का ऑर्डर, कोलार साइट, सत्तर एमएम तीस टन, कल सुबह तक` | Same as the first order |

Corrections work as people speak: `30 ton nahi nahi 32 ton` → 32 t. Number words too: `sattar mm tees ton iksath rupaye`.

## The 3-minute demo (all without keys)

1. **Order** — dictate the order sentence above → card → say "haan" → the receiver rep's chat gets it.
2. **Load** — "MP 20 3333 pe load karo, Ramesh chalayega" → the app asks which Ramesh → "Yadav wala" →
   confirm → the driver's voice note plays (Hindi, browser text-to-speech).
3. **Bill** — "MP 20 3333, 70 mm, 30 ton, 61 rupaye" → **Bills**: approve as Accountant → the customer's
   main number gets the bill with a PDF (₹ sign, CGST/SGST or IGST, amount in words). Bills over
   ₹50,000 show an e-way bill panel with every field ready to copy (the app prepares, it does not file).
4. **Dispatch** — "MP 20 3333 nikal gayi" → driver and receiver messages.
5. **Tolls** — **Chats** → "Drive the trucks": *Next toll* twice (or *Auto-run trip*) → the receiver gets
   each update and the **Trucks** screen moves.
6. **Weighbridge** — *Arrive at weighbridge* → three-way messages (operator, receiver, driver) → in the
   operator's chat: `MP 20 3333 net 30.2 ton` → within 1%, no alert. Repeat with `29.0` → the owner gets
   an alert with both weights and the 1000 kg difference.
7. **Delivered** — receiver's chat: `maal mil gaya` → DELIVERED on the Trucks screen.
8. **Noise** — send empty or garbled text → "आवाज़ साफ़ नहीं आई, एक बार फिर बोलिए", nothing is sent.

Also try: in a driver's chat, `Sonkatch nikal gaye` updates the truck's location; if a truck misses a
toll by 15 demo minutes the driver is asked "गाड़ी अभी कहाँ पहुँची?", asked once more, and then the
owner gets one alert. Demo time runs at 1 real second = 1 demo minute (`DEMO_TIME_SCALE`).

## More that works by voice

- **Add a customer or site in one sentence**, in any order — the form fills itself and every field
  stays editable: `Naya customer Gupta Traders, main number 90000 00099, GST 23ABCDE1234F1Z5, receiver
  Mohan Gupta, unka number 90000 00098, unki sites Mandideep aur Ratibad`. Names get both Roman and
  Hindi spellings; misheard numbers are kept and flagged. This also understands Bengali, Marathi,
  Gujarati, Punjabi, Tamil, Telugu, Kannada, Malayalam, Odia and Urdu.
- **The whole UI in Hinglish, हिंदी or English** (switch at the top).
- **Printable bill** (`/bills/<id>/print`) next to the PDF.

| Bills + e-way bill | Chats + truck controls | Add a customer by voice |
|---|---|---|
| ![Bills](docs/screenshots/bills.png) | ![Chats](docs/screenshots/chats.png) | ![Customers](docs/screenshots/customers-voice.png) |

| Trucks | Phone (हिंदी) |
|---|---|
| ![Trucks](docs/screenshots/track.png) | ![Phone](docs/screenshots/mobile-console.png) |

## How it works

- **One service, one port:** Next.js (App Router) pages and API routes, SQLite (better-sqlite3) in
  `data/app.db`, seeded from `data/seed.json` (fictional sample data, phone numbers `+91 90000 000xx`).
- **Speech → text:** the Wispr Flow app types into the command box (no Wispr API, no audio upload,
  no speech API). **Text → actions:** the rule parser in `lib/parser`
  (normalisation, Hindi number words, fuzzy names, truck numbers, intents, clarifications).
- **Nothing is saved or sent without confirmation** (card with Confirm / Edit / Cancel, or "haan").
- **WhatsApp is simulated** (`lib/channels`); Hindi messages are in Devanagari so voices read them well.
- **No background timers:** tolls on auto-run and missed-checkpoint follow-ups are evaluated by
  `POST /api/tick`, which the screens call while polling.

Optional setting (`.env.example`): `DEMO_TIME_SCALE` (default 60). There is no AI parser and no key.

Demo video: _link added by the team at submission._

## Developer setup

1. Install [nvm](https://github.com/nvm-sh/nvm) (macOS/Linux) or
   [nvm-windows](https://github.com/coreybutler/nvm-windows) (Windows), and
   [Docker Desktop](https://www.docker.com/products/docker-desktop/).
2. Clone the repo:
   ```bash
   git clone https://github.com/Anya-Gupta-05/Gaadi-Kahan-Hai-.git gaadi-kahan-hai && cd gaadi-kahan-hai
   ```
3. Use the pinned Node version:
   ```bash
   nvm install && nvm use        # Node 22 from .nvmrc
   ```
   On nvm-windows, which does not read `.nvmrc`, run `nvm install 22` and `nvm use 22`.
4. Install exact package versions:
   ```bash
   npm ci                        # exact versions from package-lock.json
   ```
5. Check your environment matches:
   ```bash
   npm run lock:check            # must print all PASS
   ```
6. Start the dev server:
   ```bash
   npm run dev                   # http://localhost:3000
   ```

Other commands: `npm run lint`, `npm test` (vitest), `npm run build`.

### Adding a package

```bash
npm install <pkg>               # exact version is saved automatically (.npmrc save-exact)
npm run lock:write              # update requirements.lock
```

Then commit `package.json`, `package-lock.json` and `requirements.lock` together.
`requirements.lock` is a readable summary of the environment; `package-lock.json` is what
`npm ci` actually installs from.

## Licences

Code: this repository. Fonts in `assets/fonts` (Noto Sans) are under the SIL Open Font License 1.1
(`assets/fonts/OFL.txt`).
