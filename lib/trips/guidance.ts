/**
 * Helping the owner when a sentence is only partly understood, instead of a bare "couldn't catch
 * that" (section 9.4 still applies: nothing is done, the noise line comes first):
 *
 *  - help:        "madad", "help", "what can you do", "kaise use karein" → the example commands
 *  - hints:       a sentence that sounds like an order / load / bill / dispatch / status but is
 *                 missing what the parser needs → one example of that command to say instead
 *  - unknown customer: "Gupta Traders ka order …" when Gupta Traders is not a customer → say so,
 *                 and point to the Customers screen, before asking which customer
 *  - two materials in one order sentence → a card warning naming the one left out, never dropped
 *                 silently
 * Pure functions over the transcript and the catalog.
 */
import type { Catalog, LocalizedText } from "../types";
import { extractEntities, mentionsOf } from "../parser/entities";
import type { Signals } from "../parser/intents";
import { CORRECTION_MARKERS } from "../parser/lexicon";
import { normalize } from "../parser/normalize";

const EXAMPLES = {
  CREATE_ORDER: "Sharma ji ka order, Kolar wali site, 70 mm gitti 30 ton, kal subah tak",
  ASSIGN_TRUCK: "MP 20 3333 pe load karo, Ramesh Yadav chalayega",
  CREATE_BILL: "MP 20 3333, 70 mm, 30 ton, 61 rupaye",
  DISPATCH: "MP 20 3333 nikal gayi",
  STATUS_QUERY: "Ramesh Yadav ki gaadi kahan hai",
} as const;
type Hinted = keyof typeof EXAMPLES;

// ── Help ─────────────────────────────────────────────────────────────────────

const HELP_WORDS = new Set(["help", "madad", "मदद", "सहायता", "sahayata", "examples", "example", "commands", "उदाहरण"]);
const HELP_RE = /what can (you|i)|how (do|to|does)|kya kar sakt|kya kya|kaise (use|chala|istemal|bol)|क्या कर सकत|कैसे (चला|इस्तेमाल|बोल)/i;

export function isHelpRequest(text: string, tokens: string[]): boolean {
  return tokens.some((t) => HELP_WORDS.has(t)) || HELP_RE.test(text);
}

/** Labelled help in each language: what each step is called, then the sentence to say. */
export function helpReply(): LocalizedText {
  const rows: [string, string, string, Hinted][] = [
    ["ऑर्डर", "Order", "Order", "CREATE_ORDER"],
    ["लोडिंग", "Load", "Loading", "ASSIGN_TRUCK"],
    ["बिल", "Bill", "Bill", "CREATE_BILL"],
    ["रवाना", "Dispatch", "Ravana", "DISPATCH"],
    ["गाड़ी कहाँ है", "Status", "Gaadi kahan hai", "STATUS_QUERY"],
  ];
  // One line per command (the Console shows the first line as the heading, the rest as a list).
  return {
    hi: `इस तरह बोलिए:\n${rows.map(([h, , , k]) => `${h}: "${EXAMPLES[k]}"`).join("\n")}`,
    en: `Say it like this:\n${rows.map(([, e, , k]) => `${e}: "${EXAMPLES[k]}"`).join("\n")}`,
    hinglish: `Aise boliye:\n${rows.map(([, , hl, k]) => `${hl}: "${EXAMPLES[k]}"`).join("\n")}`,
  };
}

// ── Hints after "couldn't catch that" ───────────────────────────────────────

/** English verbs the intent lexicon does not know, mapped to the command they usually mean. */
const EXTRA_SIGNALS: [RegExp, Hinted][] = [
  [/\b(send|sent|dispatch|deliver|take)\b|le\s+ja/i, "ASSIGN_TRUCK"],
  [/\b(where|status|reached|left|arrive)\b|kab|kitni gaadi|कितनी गाड़ी/i, "STATUS_QUERY"],
  [/\b(rate|price|invoice|bill)\b|rupay|रुपय/i, "CREATE_BILL"],
  [/\b(order|need|want)\b|chahiye|चाहिए/i, "CREATE_ORDER"],
  [/\b(load|driver|drive)\b|chalay|चलाए/i, "ASSIGN_TRUCK"],
];

/** A question about trucks ("has … left?", "aaj kitni gaadi nikli") is a status question, whatever verb it uses. */
const QUESTION_RE = /\?\s*$|\b(has|have|did|is|are|how many|where|when)\b|kitn[ei]|kahan|kab |kya .* (nikli|pahunchi)|कितन|कहाँ|कब /i;

/** The command the sentence most looks like, if any. */
export function likelyCommand(text: string, signals: Signals): Hinted | null {
  if (QUESTION_RE.test(text)) return "STATUS_QUERY";
  const known = (Object.keys(EXAMPLES) as Hinted[]).map((k) => [k, signals.get(k) ?? 0] as const).sort((a, b) => b[1] - a[1]);
  if (known[0][1] > 0) return known[0][0];
  return EXTRA_SIGNALS.find(([re]) => re.test(text))?.[1] ?? null;
}

/** "Aise boliye: …" for the command it looks like, or the two most common examples. */
export function hintFor(command: Hinted | null): LocalizedText {
  if (command) {
    const ex = EXAMPLES[command];
    return { hi: `ऐसे बोलिए: "${ex}"`, en: `Try saying: "${ex}"`, hinglish: `Aise boliye: "${ex}"` };
  }
  return {
    hi: `ऐसे बोलिए: "${EXAMPLES.CREATE_ORDER}" या "${EXAMPLES.STATUS_QUERY}"। सब उदाहरण: "मदद"`,
    en: `Try: "${EXAMPLES.CREATE_ORDER}" or "${EXAMPLES.STATUS_QUERY}". Say "help" for all examples.`,
    hinglish: `Aise boliye: "${EXAMPLES.CREATE_ORDER}" ya "${EXAMPLES.STATUS_QUERY}". Saare examples: "madad"`,
  };
}

// ── Unknown customer ─────────────────────────────────────────────────────────

const NOT_A_NAME = new Set([
  "aaj", "kal", "parso", "abhi", "ek", "do", "naya", "nayi", "mera", "hamara", "is", "us", "pichla", "agla", "wo", "ye", "an", "a", "the", "my", "new",
  "आज", "कल", "परसों", "अभी", "एक", "नया", "मेरा", "हमारा", "पिछला", "अगला",
]);
const HONORIFIC = /\s+(ji|जी|bhai|भाई|sahab|साहब|seth|सेठ)$/i;
const ORDER_PATTERNS = [
  /^\s*(?:naya\s+|नया\s+)?(.+?)\s+(?:ka|ki|ke|का|की|के|ko|को)\s+(?:naya\s+|नया\s+)?(?:order|ऑर्डर|आर्डर|ordr)\b/i,
  /^\s*(.+?)\s+(?:ko|को)\s+.*?(?:chahiye|चाहिए|bhejo|भेजो)/i,
  /\border\s+for\s+(.+?)(?:[,.]|\s+\d|\s+(?:site|at|of)\b|$)/i,
];

/**
 * The customer name in an order sentence when it matches no customer ("Gupta Traders ka order …"
 * → "Gupta Traders"). Only called when the parser found no customer.
 */
export function unknownCustomerName(transcript: string): string | null {
  const text = transcript.split(" → ")[0];
  for (const re of ORDER_PATTERNS) {
    const m = text.match(re);
    if (!m) continue;
    const name = m[1].replace(/[,.!?;:"']+/g, " ").replace(/\s+/g, " ").trim().replace(HONORIFIC, "").trim();
    const words = name.split(" ");
    if (!name || /\d/.test(name) || words.length > 4 || words.every((w) => NOT_A_NAME.has(w.toLowerCase()))) continue;
    return name;
  }
  return null;
}

export function unknownCustomerNote(name: string): LocalizedText {
  return {
    hi: `"${name}" अभी पार्टी लिस्ट में नहीं है — नई पार्टी Customers में जोड़िए।`,
    en: `"${name}" isn't a customer yet — add it on the Customers screen.`,
    hinglish: `"${name}" abhi party list mein nahi hai — nayi party Customers mein jodiye.`,
  };
}

// ── Two materials in one order ───────────────────────────────────────────────

const tonsText = (n: number) => String(Math.round(n * 1000) / 1000);

/**
 * Other materials (with their quantities) named in an order sentence besides the one on the card:
 * "70 mm 30 ton aur 20 mm 10 ton" → the card has one; the other is reported, never dropped
 * silently. Corrections ("70 mm nahi, 20 mm") are not a second material.
 */
export function otherMaterials(transcript: string, catalog: Catalog, now: string, chosenId: string): { materialId: string; tons: number | null }[] {
  const tokens = normalize(transcript.split(" → ")[0]).tokens;
  if (tokens.some((t) => CORRECTION_MARKERS.has(t))) return [];
  const ext = extractEntities(tokens, catalog, now);
  const mats = mentionsOf(ext, "material").filter((m) => m.ids.length === 1);
  const out: { materialId: string; tons: number | null }[] = [];
  for (const m of mats) {
    const id = m.ids[0];
    if (id === chosenId || out.some((o) => o.materialId === id)) continue;
    // Its quantity: the nearest one after it, before the next material.
    const next = mats.find((x) => x.start > m.start)?.start ?? Infinity;
    const q = ext.quantities.find((x) => x.start >= m.end && x.start < next) ?? ext.bare.find((x) => x.start >= m.end && x.start < next);
    out.push({ materialId: id, tons: q ? q.value : null });
  }
  return out;
}

export function otherMaterialsWarning(others: { name: string; nameHi: string; tons: number | null }[], kept: { name: string; nameHi: string; tons: number }): LocalizedText {
  const en = others.map((o) => `${o.name}${o.tons ? ` ${tonsText(o.tons)} t` : ""}`).join(", ");
  const hi = others.map((o) => `${o.nameHi}${o.tons ? ` ${tonsText(o.tons)} टन` : ""}`).join(", ");
  return {
    en: `You also said ${en}. One order is one material: this card is only ${kept.name} ${tonsText(kept.tons)} t — say the other as its own order.`,
    hi: `आपने ${hi} भी कहा। एक ऑर्डर में एक माल: यह कार्ड सिर्फ़ ${kept.nameHi} ${tonsText(kept.tons)} टन का है — दूसरा माल अलग ऑर्डर में बोलिए।`,
    hinglish: `Aapne ${en} bhi kaha. Ek order mein ek maal: ye card sirf ${kept.name} ${tonsText(kept.tons)} ton ka hai — doosra maal alag order mein boliye.`,
  };
}
