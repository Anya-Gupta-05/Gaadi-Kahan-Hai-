/**
 * Add a customer or a site by speaking (POST /api/customers/parse). One sentence, dictated with
 * Wispr Flow or typed, fills the whole form; the owner checks it, fixes anything misheard and saves.
 * Nothing is saved here.
 *
 *   "Ek naya customer add karo, company ka naam Shri Dham Traders hai, main number 98270 60220 hai
 *    aur GST number 23ABCDE1234F1Z5, receiver Ankur Gupta, unka number 90000 00098,
 *    unki sites Kolar aur Mandideep"
 *   "श्रीधाम Traders के नाम से। उनका number लिखो …"   (labels after the value work too)
 *   "Sharma ji ki nayi site Mandideep, address Plot 12 Industrial Area, pin 462046,
 *    receiver Anil Verma 90000 00097, kanta Kolar wala"
 *
 * How (the details can come in any order):
 *  1. Phone numbers, GSTINs and PINs are taken out by pattern first. A number that is clearly a phone
 *     but has the wrong length (Wispr heard 11 digits) is kept as heard, so the form can show it for
 *     fixing instead of dropping it.
 *  2. The text is split into clauses (commas, "aur"/"and", "।"), and each clause into words.
 *  3. Field labels ("naam", "number", "main number", "GST", "receiver", "pata", "pin", "kanta",
 *     "sites", "log … bolte hain") are found; each label takes the words after it, or the words
 *     before it when nothing follows ("Gupta Traders ke naam se"). "unka/uska number" goes to the
 *     last person named. "nahi"/"sorry" inside a value keeps only what comes after it.
 *  4. A clause with no label is the name if none is set yet, or continues the address / site list.
 *     Anything left over is returned in `unused`, so the owner sees what was not understood.
 * Roman names get a Devanagari spelling and Devanagari names a Roman one (lib/parser/translit.ts);
 * those and the state code from the PIN are reported in `guessed`, so the form can mark them.
 */
import type { Catalog, ContactDraft, ContactKind } from "../types";
import { fuzzyWordMatch } from "./entities";
import { wordsFor } from "./languages";
import { toCommonScript, UNKNOWN_SCRIPT_RE } from "./scripts";
import { DEVANAGARI_RE, matchKey, toAsciiDigits } from "./text";
import { toDevanagari, toRoman } from "./translit";

/** Words compared the way the spoken text is: other Indian scripts in Devanagari, then matchKey. */
const key = (w: string) => matchKey(toCommonScript(w).text);
const set = (...words: string[]) => new Set(words.map(key));

type Cat = "GST" | "STATE" | "PIN" | "ADDR" | "ALIAS" | "KANTA" | "ROUTE" | "REP" | "MAIN" | "PHONE" | "NAME" | "SITE" | "PRONOUN" | "COMPANY";

/** Label words, checked in this order (a word belongs to the first set that has it). */
const LABELS: [Cat, Set<string>][] = [
  ["GST", set("gst", "gstin", "जीएसटी", ...wordsFor("GST"))],
  ["STATE", set("state", "rajya", "राज्य", "स्टेट", ...wordsFor("STATE"))],
  ["PIN", set("pin", "pincode", "code", "पिन", "पिनकोड", "कोड", ...wordsFor("PIN"))],
  ["ADDR", set("address", "adress", "addres", "pata", "location", "पता", "एड्रेस", ...wordsFor("ADDR"))],
  ["ALIAS", set("bolte", "bulate", "kehte", "kahte", "called", "alias", "urf", "बोलते", "कहते", "बुलाते", "उर्फ", ...wordsFor("ALIAS"))],
  ["KANTA", set("kanta", "kaanta", "kante", "dharam", "dharamkanta", "weighbridge", "कांटा", "काँटा", "कांटे", "धर्मकांटा", "धरम", ...wordsFor("KANTA"))],
  ["ROUTE", set("route", "rasta", "raasta", "रूट", "रास्ता", ...wordsFor("ROUTE"))],
  ["REP", set("receiver", "reciever", "reciver", "risiver", "rep", "representative", "incharge", "supervisor", "munshi", "manager", "person", "रिसीवर", "इंचार्ज", "सुपरवाइजर", "मुंशी", "मैनेजर", "प्रतिनिधि", "milenge", "मिलेंगे", "lenge", "लेंगे", ...wordsFor("REP"))],
  ["MAIN", set("main", "mukhya", "office", "owner", "maalik", "malik", "मेन", "मुख्य", "ऑफिस", "मालिक", ...wordsFor("MAIN"))],
  ["PHONE", set("number", "no", "num", "nambar", "numbar", "phone", "mobile", "contact", "नंबर", "नम्बर", "फोन", "फ़ोन", "मोबाइल", ...wordsFor("PHONE"))],
  ["NAME", set("naam", "name", "नाम", ...wordsFor("NAME"))],
  ["SITE", set("site", "sites", "sait", "साइट", "साइटें", "साइट्स", ...wordsFor("SITE"))],
  ["PRONOUN", set("unka", "uska", "inka", "iska", "unke", "uske", "inke", "unki", "uski", "inki", "their", "his", "her", "its", "उनका", "उसका", "इनका", "उनके", "उसके", "इनके", "उनकी", "उसकी", "इनकी", ...wordsFor("PRONOUN"))],
  ["COMPANY", set("customer", "party", "grahak", "client", "ग्राहक", "पार्टी", "कस्टमर", ...wordsFor("COMPANY"))],
];
/** "company"/"firm" are labels only at the start of a clause or before "ka"/"naam" — "Gupta Company" is a name. */
const COMPANY_SOFT = set("company", "firm", "kampani", "कंपनी", "फर्म", ...wordsFor("COMPANY_SOFT"));
const KANTA_WORDS = LABELS.find(([c]) => c === "KANTA")![1];
const NAME_WORDS = LABELS.find(([c]) => c === "NAME")![1];
const LINK = set("ka", "ki", "ke", "का", "की", "के", "naam", "name", "नाम");
/** Labels that can sit inside an address ("near site office") without starting a new field. */
const SOFT: Cat[] = ["SITE", "MAIN", "COMPANY", "PRONOUN"];
/** A spoken correction: keep only what follows ("98270 60220, nahi, 98270 60221"). */
const CORRECTION = set("nahi", "nahin", "nai", "नहीं", "नही", "sorry", "galat", "गलत", ...wordsFor("CORRECTION"));
const OR = set("ya", "or", "या", "athva", "अथवा");
/** Words that are never part of a name. */
const FILLER = set(
  "naya", "nayi", "naye", "nae", "new", "add", "jodo", "jod", "karo", "kar", "karna", "karni", "karein", "kariye", "do", "dijiye", "dedo",
  "banao", "save", "please", "plz", "hai", "hain", "he", "hoon", "hu", "ka", "ki", "ke", "ko", "se", "is", "are", "the", "a", "an", "of", "for",
  "wala", "wali", "wale", "mera", "meri", "hamara", "hamari", "also", "bhi", "ye", "yeh", "yehh", "ji", "sahab", "sir", "bhai", "log", "unko", "usko", "umm", "um", "uh",
  "toh", "to", "ek", "likho", "likh", "lo", "note", "yahan", "yaha", "wahan", "par", "pe", "me", "mein", "jo", "liye", "acha", "achha", "ok", "okay",
  "matlab", "wo", "woh", "arre", "maal", "inko", "unhe", "this", "bas", "hi",
  "नया", "नए", "नई", "नयी", "एक", "है", "हैं", "हूँ", "का", "की", "के", "को", "से", "वाला", "वाली", "वाले", "यह", "ये", "जोड़ो", "जोड़ें", "जोड़िए",
  "करो", "करना", "करें", "करिए", "कीजिए", "लिखो", "लिखिए", "लिख", "लो", "जी", "साहब", "भाई", "लोग", "यहाँ", "वहाँ", "पर", "पे", "में", "भी", "जो", "लिए",
  "अच्छा", "मतलब", "वो", "अरे", "माल", "दो", "दीजिए", "बस", "ही", "और",
  ...wordsFor("FILLER"),
);
/** Words that join two details ("aur", "and", "এবং", "మరియు" …): the text is split there. */
const AND = ["aur", "and", "और", "tatha", "तथा", "phir", "fir", "फिर", ...wordsFor("AND").map((w) => toCommonScript(w).text)];
const CLAUSE_RE = new RegExp(`[,;।|\\n!?]+|\\.(?=\\s|$)|\\s+(?:${AND.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})\\s+`, "i");

const GSTIN_RE = /\b\d{2}\s?[A-Za-z]{5}\s?\d{4}\s?[A-Za-z]\s?[A-Za-z\d]\s?[Zz]\s?[A-Za-z\d]\b/g;
/** A run of digit groups ("+91 98270 60220", "462 046"), not touching letters ("23ABCD123F1Z5"). */
const DIGIT_RUN_RE = /(?<![\p{L}\p{N}])\+?\d+(?:[ -]\d+)*(?![\p{L}\p{N}])/gu;
const SLOT_RE = /^⟪(\d+)⟫$/;

/** State code from the first two digits of a PIN (place of supply needs it). */
const PIN_STATE: [number, number, string][] = [
  [11, 11, "07"], [12, 13, "06"], [14, 16, "03"], [17, 17, "02"], [18, 19, "01"], [20, 28, "09"], [30, 34, "08"],
  [36, 39, "24"], [40, 44, "27"], [45, 48, "23"], [49, 49, "22"], [50, 50, "36"], [51, 53, "37"], [56, 59, "29"],
  [60, 64, "33"], [67, 69, "32"], [70, 74, "19"], [75, 77, "21"], [78, 78, "18"], [80, 81, "10"], [82, 83, "20"], [84, 85, "10"],
];
export function stateFromPin(pin: string): string | null {
  const p = Number(pin.slice(0, 2));
  return PIN_STATE.find(([a, b]) => p >= a && p <= b)?.[2] ?? null;
}

const formatPhone = (digits: string) => `+91 ${digits.slice(0, 5)} ${digits.slice(5)}`;
/** Ten phone digits from what was heard (+91 / 0 prefix allowed), or null. */
function phoneDigits(d: string): string | null {
  if (d.length === 10) return d;
  if (d.length === 12 && d.startsWith("91")) return d.slice(2);
  if (d.length === 11 && d.startsWith("0")) return d.slice(1);
  return null;
}
// \p{M} keeps Devanagari vowel signs (नया ends in the sign ा).
const stripPunct = (w: string) => w.replace(/^[^\p{L}\p{M}\p{N}+]+|[^\p{L}\p{M}\p{N}]+$/gu, "");
const titleIfLower = (s: string) => (s === s.toLowerCase() ? s.replace(/(^|\s)([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase()) : s);

type Slot = { type: "phone" | "gst" | "pin"; value: string };
/** `alien`: still in a script the parser does not know; never a name, reported as not understood. */
type Tok = { w: string; k: string; slot?: number; cat: Cat | null; filler: boolean; used: boolean; alien: boolean };
type Group = { s: number; e: number; cats: Set<Cat> };

/** Takes phones, GSTINs and PINs out of the text, leaving ⟪n⟫ markers in their place. */
function extractSlots(text: string, slots: Slot[]): string {
  const put = (type: Slot["type"], value: string) => {
    slots.push({ type, value });
    return ` ⟪${slots.length - 1}⟫ `;
  };
  return toAsciiDigits(text.normalize("NFC"))
    .replace(GSTIN_RE, (m) => put("gst", m.replace(/\s/g, "").toUpperCase()))
    .replace(DIGIT_RUN_RE, (run) => {
      const groups = run.replace(/^\+/, "").split(/[ -]+/);
      const out: string[] = [];
      let i = 0;
      while (i < groups.length) {
        let acc = "";
        let hit = -1;
        for (let j = i; j < groups.length && acc.length < 13; j++) {
          acc += groups[j];
          if (phoneDigits(acc)) {
            hit = j;
            break;
          }
        }
        if (hit >= 0) {
          out.push(put("phone", formatPhone(phoneDigits(acc)!)));
          i = hit + 1;
          continue;
        }
        const rest = groups.slice(i).join("");
        if (rest.length === 6) out.push(put("pin", rest));
        // Phone-like but the wrong length: keep it as heard so the owner can fix it.
        else if (rest.length >= 8 && rest.length <= 13) out.push(put("phone", rest));
        else {
          out.push(groups[i]);
          i++;
          continue;
        }
        break;
      }
      return out.join(" ");
    });
}

function category(keys: string[], i: number): Cat | null {
  const k = keys[i];
  for (const [cat, words] of LABELS) if (words.has(k)) return cat;
  if (COMPANY_SOFT.has(k)) {
    const atStart = keys.slice(0, i).every((x) => FILLER.has(x));
    const next = keys[i + 1] ?? "";
    if (atStart || LINK.has(next) || NAME_WORDS.has(next)) return "COMPANY";
  }
  return null;
}

function tokenize(clause: string): Tok[] {
  const raw = clause
    .split(/\s+/)
    .map((r) => {
      const m = r.match(SLOT_RE);
      return m ? { w: r, slot: Number(m[1]) } : { w: stripPunct(r) };
    })
    .filter((t) => t.w);
  const keys = raw.map((t) => (t.slot === undefined ? matchKey(t.w) : ""));
  return raw.map((t, i) => ({
    ...t,
    k: keys[i],
    cat: t.slot === undefined ? category(keys, i) : null,
    filler: t.slot === undefined && FILLER.has(keys[i]),
    used: false,
    alien: t.slot === undefined && UNKNOWN_SCRIPT_RE.test(t.w),
  }));
}

/** Runs of label words (filler like "ka" may sit between them): "receiver ka number", "unka GST number". */
function labelGroups(toks: Tok[], inAddress: boolean): Group[] {
  const groups: Group[] = [];
  toks.forEach((t, i) => {
    if (!t.cat) return;
    const g = groups.at(-1);
    if (g && toks.slice(g.e + 1, i).every((x) => x.filler)) {
      g.e = i;
      g.cats.add(t.cat);
    } else groups.push({ s: i, e: i, cats: new Set([t.cat]) });
  });
  // Inside an address, "site", "office" etc. are part of it ("near site office"), unless they start a
  // continuation clause or name something ("site ka naam …").
  const firstContent = toks.findIndex((t) => !t.filler);
  let addr = inAddress;
  return groups.filter((g) => {
    const soft = [...g.cats].every((c) => SOFT.includes(c));
    if (addr && soft && !(inAddress && g.s === firstContent && !groups.some((x) => x.cats.has("ADDR")))) {
      for (let i = g.s; i <= g.e; i++) toks[i].cat = null;
      return false;
    }
    if (g.cats.has("ADDR")) addr = true;
    else if (!soft) addr = false;
    return true;
  });
}

/** Longest customer alias among the unused tokens, earliest first, as token indices. */
function findCustomer(toks: Tok[], idx: number[], catalog: Catalog): { id: string; at: number[] } | null {
  const keys = idx.map((i) => toks[i].k);
  let best: { id: string; at: number[]; len: number; pos: number } | null = null;
  for (const cust of catalog.customers) {
    for (const alias of cust.aliases) {
      const parts = alias.split(/\s+/).map(matchKey).filter((t) => t && !FILLER.has(t));
      if (!parts.length) continue;
      for (let i = 0; i + parts.length <= keys.length; i++) {
        if (!parts.every((p, k) => fuzzyWordMatch(keys[i + k], p))) continue;
        if (!best || parts.length > best.len || (parts.length === best.len && i < best.pos)) {
          best = { id: cust.id, at: parts.map((_, k) => idx[i + k]), len: parts.length, pos: i };
        }
      }
    }
  }
  return best && { id: best.id, at: best.at };
}

/** Best match of the heard words against names (weighbridges, routes). */
function bestByWords<T extends { id: string }>(heard: string[], items: T[], label: (t: T) => string): string | null {
  // Names in the catalog are Roman; "मिसरोद" is compared as "misarod" too.
  const keys = heard.flatMap((h) => (DEVANAGARI_RE.test(h) ? [matchKey(h), matchKey(toRoman(h))] : [matchKey(h)])).filter(Boolean);
  let best: { id: string; score: number } | null = null;
  for (const item of items) {
    const toks = label(item)
      .split(/[\s,()—-]+/)
      .map(matchKey)
      .filter((k) => k && !KANTA_WORDS.has(k) && !["to", "plant", "sample", "highway"].includes(k));
    // Exact words count double, so "Nagpur" beats a fuzzy "Nagar".
    const score = keys.reduce((n, h) => n + (toks.includes(h) ? 2 : toks.some((t) => fuzzyWordMatch(h, t)) ? 1 : 0), 0);
    if (score > 0 && (!best || score > best.score)) best = { id: item.id, score };
  }
  return best?.id ?? null;
}

export function parseContactText(kind: ContactKind, text: string, catalog: Catalog): ContactDraft {
  const fields: Record<string, string> = {};
  const guessed = new Set<string>();
  const unused: string[] = [];
  const aliases: string[] = [];
  const sites: string[] = [];
  const repKey = kind === "customer" ? "defaultRepName" : "repName";
  const repHiKey = kind === "customer" ? "defaultRepNameHi" : "repNameHi";
  const repPhoneKey = kind === "customer" ? "defaultRepPhone" : "repPhone";
  // Kept in an object: it is updated inside callbacks, which TypeScript's narrowing does not see.
  const ctx: { last: "main" | "rep" | "addr" | "sites" | null } = { last: null };
  // What was filled ctx.last, so "…, nahi nahi, 90000 00097" in its own clause replaces it.
  let lastPhone: "main" | "rep" | null = null;
  let lastName: [string, string] | null = null;

  // Bengali, Tamil, Urdu … are read in Devanagari; `common.original` gives back the words as heard.
  const common = toCommonScript(text);
  const asHeard = (t: Tok) => common.original.get(t.w) ?? t.w;
  const slots: Slot[] = [];
  const clauses = extractSlots(common.text, slots)
    .split(CLAUSE_RE)
    .map(tokenize)
    .filter((toks) => toks.length);

  /** Name (or rep name) from heard words; the other script is guessed. Mixed "श्रीधाम Traders" works. */
  const putName = (key: string, keyHi: string, words: Tok[]) => {
    const heard = words.map((t) => t.w).join(" ");
    if (!heard) return;
    lastName = [key, keyHi];
    const hasHindi = DEVANAGARI_RE.test(heard);
    const hasRoman = /[A-Za-z]/.test(heard);
    fields[key] = hasHindi ? toRoman(heard) : titleIfLower(heard);
    fields[keyHi] = hasRoman ? toDevanagari(heard) : heard;
    if (hasHindi) guessed.add(key);
    else guessed.delete(key);
    if (hasRoman || words.some((t) => common.original.has(t.w))) guessed.add(keyHi);
    else guessed.delete(keyHi);
  };
  /** The address goes on the bill PDF, which cannot show Devanagari: Hindi is spelled in Roman (marked as guessed). */
  const setAddress = (heard: string, append = false) => {
    const text = DEVANAGARI_RE.test(heard) ? toRoman(heard) : heard;
    if (text !== heard) guessed.add("address");
    fields.address = append && fields.address ? `${fields.address}, ${text}` : text;
  };
  /** First phone to `who`, a second one to the other contact (customer only). */
  const putPhones = (who: "main" | "rep", phones: Tok[]) => {
    const [a, b] = phones.map((t) => slots[t.slot!].value);
    if (!a) return;
    const mainOk = kind === "customer";
    lastPhone = who === "main" && mainOk ? "main" : "rep";
    if (who === "main" && mainOk) {
      fields.mainPhone = a;
      if (b && !fields[repPhoneKey]) fields[repPhoneKey] = b;
    } else {
      fields[repPhoneKey] = a;
      if (b && mainOk && !fields.mainPhone) fields.mainPhone = b;
    }
  };
  /** A phone with no label: the last person spoken about, else the first empty number. */
  const contextWho = (): "main" | "rep" => (kind === "site" || ctx.last === "rep" || fields.mainPhone ? "rep" : "main");
  const splitList = (words: Tok[]) => {
    const out: string[][] = [[]];
    for (const t of words) {
      if (OR.has(t.k)) out.push([]);
      else out.at(-1)!.push(t.w);
    }
    // Site names are kept in Roman letters, like the site form's name field.
    return out
      .map((p) => p.join(" "))
      .filter(Boolean)
      .map((n) => (DEVANAGARI_RE.test(n) ? toRoman(n) : n));
  };

  for (const toks of clauses) {
    const addressBefore = ctx.last === "addr";
    const groups = labelGroups(toks, addressBefore);
    const all = toks.map((_, i) => i);
    const free = (from: number, to: number) => all.slice(from, to).filter((i) => !toks[i].used);
    const isWord = (t: Tok) => t.slot === undefined && !t.filler && !t.cat && !t.alien && !CORRECTION.has(t.k);
    const slotOf = (type: Slot["type"]) => (t: Tok) => t.slot !== undefined && slots[t.slot].type === type;

    // The customer of a site is named in the site's own clause, never in the receiver/address/kanta
    // ones ("receiver Anil Verma" must not pick Verma Builders).
    const cats = new Set(groups.flatMap((g) => [...g.cats]));
    if (kind === "site" && !fields.customerId && !(["REP", "ADDR", "KANTA", "ROUTE", "ALIAS", "PRONOUN", "GST", "PIN"] as Cat[]).some((c) => cats.has(c))) {
      const cust = findCustomer(toks, all.filter((i) => isWord(toks[i])), catalog);
      if (cust) {
        fields.customerId = cust.id;
        cust.at.forEach((i) => (toks[i].used = true));
      }
    }

    groups.forEach((g, gi) => {
      const next = groups[gi + 1];
      const prev = groups[gi - 1];
      /** The value: tokens after the label, or before it when nothing useful follows ("X ke naam se"). */
      const region = (want: (t: Tok) => boolean): Tok[] => {
        for (const idx of [free(g.e + 1, next ? next.s : toks.length), free(prev ? prev.e + 1 : 0, g.s)]) {
          let r = idx.map((i) => toks[i]);
          const corr = r.findLastIndex((t) => CORRECTION.has(t.k));
          if (corr >= 0) r = r.slice(corr + 1);
          const hit = r.filter(want);
          if (hit.length) return hit;
        }
        return [];
      };
      const use = (ts: Tok[]) => {
        ts.forEach((t) => (t.used = true));
        return ts;
      };
      const words = () => region(isWord);
      const nameWords = () => region((t) => isWord(t) && !/^\d+$/.test(t.w));
      const phones = () => region(slotOf("phone"));
      const c = g.cats;
      const pronounWho = ctx.last === "rep" ? "rep" : "main";

      if (c.has("GST")) {
        const strict = use(region(slotOf("gst")))[0];
        if (strict) fields.gstin = slots[strict.slot!].value;
        else {
          // Misheard GSTIN ("23ABCD123F1Z5"): keep it so the form can flag it.
          const parts = use(region((t) => t.slot === undefined && !t.cat && !t.filler && /^[A-Za-z0-9]+$/.test(t.w) && (/\d/.test(t.w) || t.w === t.w.toUpperCase())));
          if (parts.length) fields.gstin = parts.map((t) => t.w).join("").toUpperCase();
        }
        ctx.last = "main";
      } else if (c.has("STATE")) {
        const code = use(region((t) => t.slot === undefined && /^\d{2}$/.test(t.w)))[0];
        if (code) fields.stateCode = code.w;
        ctx.last = null;
      } else if (c.has("PIN") && !c.has("PHONE")) {
        const pin = use(region(slotOf("pin")))[0] ?? use(region((t) => t.slot === undefined && /^\d{3,7}$/.test(t.w)))[0];
        if (pin && kind === "site") fields.pin = pin.slot !== undefined ? slots[pin.slot].value : pin.w;
        ctx.last = null;
      } else if (c.has("ADDR")) {
        if (kind !== "site") return;
        const idx = free(g.e + 1, next ? next.s : toks.length);
        const ts = idx.map((i) => toks[i]);
        const pin = ts.find(slotOf("pin"));
        if (pin) {
          fields.pin = slots[pin.slot!].value;
          pin.used = true;
        }
        const body = ts.filter((t) => t.slot === undefined);
        while (body.length && body[0].filler) body.shift();
        while (body.length && body.at(-1)!.filler) body.pop();
        if (body.length) setAddress(use(body).map((t) => t.w).join(" "));
        ctx.last = "addr";
      } else if (c.has("ALIAS")) {
        aliases.push(...splitList(use(nameWords())));
        ctx.last = null;
      } else if (c.has("KANTA") || c.has("ROUTE")) {
        if (kind !== "site") return;
        const ws = words();
        const id = c.has("KANTA")
          ? bestByWords(ws.map((t) => t.w), catalog.weighbridges, (w) => w.name)
          : bestByWords(ws.map((t) => t.w), catalog.routes, (r) => r.name.split(/\bto\b/i).pop() ?? r.name);
        if (id) {
          use(ws);
          fields[c.has("KANTA") ? "weighbridgeId" : "routeId"] = id;
        }
        ctx.last = null;
      } else if (c.has("REP") || (c.has("PRONOUN") && c.has("NAME") && ctx.last === "rep")) {
        putName(repKey, repHiKey, use(nameWords()));
        putPhones("rep", use(phones()));
        ctx.last = "rep";
      } else if (c.has("PHONE") || c.has("MAIN")) {
        const who = c.has("MAIN") ? "main" : c.has("PRONOUN") ? pronounWho : contextWho();
        putPhones(who, use(phones()));
        ctx.last = who;
      } else if (c.has("SITE") && kind === "customer") {
        sites.push(...splitList(use(nameWords())));
        ctx.last = "sites";
      } else if (c.has("COMPANY") && kind === "site" && !c.has("SITE")) {
        const idx = free(g.e + 1, next ? next.s : toks.length).filter((i) => isWord(toks[i]));
        const cust = findCustomer(toks, idx.length ? idx : free(prev ? prev.e + 1 : 0, g.s).filter((i) => isWord(toks[i])), catalog);
        if (cust) {
          fields.customerId = cust.id;
          cust.at.forEach((i) => (toks[i].used = true));
        }
      } else if (c.has("NAME") || c.has("SITE") || c.has("COMPANY")) {
        putName("name", "nameHi", use(nameWords()));
        putPhones(kind === "customer" ? "main" : "rep", use(phones()));
        ctx.last = "main";
      } else if (c.has("PRONOUN")) {
        putPhones(kind === "customer" ? pronounWho : "rep", use(phones()));
      }
    });

    // Whatever no label took.
    const leftWords = toks.filter((t) => !t.used && isWord(t));
    const leftPhones = toks.filter((t) => !t.used && slotOf("phone")(t));
    for (const t of toks.filter((x) => !x.used && x.slot !== undefined)) {
      const s = slots[t.slot!];
      if (s.type === "gst" && !fields.gstin) fields.gstin = s.value;
      if (s.type === "pin" && kind === "site" && !fields.pin) fields.pin = s.value;
    }
    const unlabeled = groups.length === 0;
    const onlyPhoneLabels = groups.every((g) => [...g.cats].every((c) => c === "PHONE" || c === "MAIN" || c === "PRONOUN"));
    const firstWord = toks.find((t) => !t.filler);
    if (unlabeled && firstWord && CORRECTION.has(firstWord.k) && (leftPhones.length || leftWords.length)) {
      if (leftPhones.length) putPhones(lastPhone ?? contextWho(), leftPhones);
      else if (lastName) putName(lastName[0], lastName[1], leftWords);
    } else if (leftWords.length && unlabeled && addressBefore && !leftPhones.length) {
      // "address Plot 12, Industrial Area" → the second clause continues the address.
      const body = toks.filter((t) => t.slot === undefined && !t.used);
      while (body.length && body[0].filler) body.shift();
      while (body.length && body.at(-1)!.filler) body.pop();
      setAddress(body.map((t) => t.w).join(" "), true);
    } else if (leftWords.length && unlabeled && ctx.last === "sites" && !leftPhones.length) {
      sites.push(...splitList(leftWords));
    } else if (leftWords.length && !fields.name && onlyPhoneLabels) {
      // No name yet: "Gupta Traders", or "Gupta Traders ka number …".
      putName("name", "nameHi", leftWords.filter((t) => !/^\d+$/.test(t.w)));
      putPhones(kind === "customer" ? "main" : "rep", leftPhones);
      ctx.last = "main";
    } else if (leftWords.length && unlabeled && leftPhones.length && !fields[repKey]) {
      // A second name said with its own number is the receiver: "…, Mohan Gupta 90000 00098".
      putName(repKey, repHiKey, leftWords);
      putPhones("rep", leftPhones);
      ctx.last = "rep";
    } else {
      if (leftWords.length) unused.push(leftWords.map(asHeard).join(" "));
      if (leftPhones.length) putPhones(contextWho(), leftPhones);
    }
    const alien = toks.filter((t) => !t.used && t.alien);
    if (alien.length) unused.push(alien.map((t) => t.w).join(" "));
  }

  if (aliases.length) fields.aliases = aliases.join(", ");
  if (sites.length) fields.sites = sites.join(", ");
  if (kind === "site" && fields.pin && !fields.stateCode) {
    const code = stateFromPin(fields.pin);
    if (code) {
      fields.stateCode = code;
      guessed.add("stateCode");
    }
  }
  return { kind, fields, guessed: [...guessed].filter((k) => fields[k]), unused, heard: text.trim() };
}
