/**
 * Brings text in other Indian scripts into Devanagari, so the add-customer/site parser (and the
 * Hindi ⇄ Roman name spelling) works the same for every language Wispr Flow may type:
 *
 *  - Bengali, Gurmukhi (Punjabi), Gujarati, Odia, Tamil, Telugu, Kannada and Malayalam are laid out
 *    in Unicode exactly like Devanagari (all come from ISCII), so each letter maps by its position
 *    in its block: ગુપ્તા → गुप्ता, గుప్తా → गुप्ता, মোহন → मोहन. A few letters that only one script
 *    has (Malayalam chillu, Gurmukhi tippi, Bengali khanda-ta, Tamil ழ ற ன) are mapped by hand, and
 *    Tamil's shared k/g, t/d, p/b letters follow its sound rule (TAMIL_VOICED).
 *  - Urdu (Perso-Arabic) uses a letter table. Short vowels are not written in Urdu, so names come out
 *    rough (گپتا → "गपता"); they are always marked as guessed on the form.
 *
 * Words end without a halant afterwards (Telugu/Tamil/Kannada write "నంబర్" = "नंबर्"), so "नंबर"
 * matches. Digits of every script become 0–9. Pure; runs on the server and in the browser.
 */

/** Characters with no position match in Devanagari (or one that means something else). */
const SPECIAL: Record<string, string> = {
  "ੰ": "ं", // Gurmukhi tippi
  "ੱ": "", // Gurmukhi addak (doubles the next consonant)
  "ੲ": "इ",
  "ੳ": "उ",
  "ੵ": "",
  "ৎ": "त्", // Bengali khanda ta
  "ৰ": "र", // Assamese ra
  "ৱ": "व", // Assamese wa
  "ୱ": "व", // Odia wa
  "ୖ": "",
  "ୗ": "",
  "ౕ": "",
  "ౖ": "",
  "ೕ": "",
  "ೖ": "",
  "ೞ": "ळ",
  "ௗ": "ौ",
  "ൗ": "ौ",
  "ൺ": "ण्", // Malayalam chillu letters
  "ൻ": "न्",
  "ർ": "र्",
  "ൽ": "ल्",
  "ൾ": "ळ्",
  "ൿ": "क्",
  "ൔ": "म्",
  "ൕ": "य्",
  "ൖ": "ळ्",
};
/** Devanagari letters that the position map can produce but Hindi spells differently. */
const FIX: Record<string, string> = { "ॆ": "े", "ॊ": "ो", "ऎ": "ए", "ऒ": "ओ", "ऩ": "न", "ऱ": "र", "ऴ": "ळ", "ॏ": "ौ" };

function indicChar(c: string): string {
  if (SPECIAL[c] !== undefined) return SPECIAL[c];
  const cp = c.codePointAt(0)!;
  if (cp < 0x0980 || cp > 0x0d7f) return FIX[c] ?? c;
  const d = String.fromCodePoint(0x0900 + ((cp - 0x0980) % 0x80));
  return FIX[d] ?? d;
}

// ── Urdu ────────────────────────────────────────────────────────────────────────────────────────

const URDU: Record<string, string> = {
  ب: "ब", پ: "प", ت: "त", ٹ: "ट", ث: "स", ج: "ज", چ: "च", ح: "ह", خ: "ख", د: "द", ڈ: "ड", ذ: "ज", ر: "र", ڑ: "ड़",
  ز: "ज", ژ: "झ", س: "स", ش: "श", ص: "स", ض: "ज", ط: "त", ظ: "ज", غ: "ग", ف: "फ", ق: "क", ک: "क", ك: "क", گ: "ग",
  ل: "ल", م: "म", ن: "न", ة: "ह",
};
const ASPIRATE: Record<string, string> = { ब: "भ", प: "फ", त: "थ", ट: "ठ", ज: "झ", च: "छ", द: "ध", ड: "ढ", क: "ख", ग: "घ" };
const URDU_PUNCT: Record<string, string> = { "،": ",", "۔": "।", "؛": ";", "؟": "?" };

function urduWord(word: string): string {
  const chars = Array.from(word);
  let out = "";
  chars.forEach((c, i) => {
    const first = i === 0;
    const last = i === chars.length - 1;
    if (c === "ھ") {
      const prev = out.slice(-1);
      out = ASPIRATE[prev] ? out.slice(0, -1) + ASPIRATE[prev] : out + "ह";
    } else if (c === "آ") out += first ? "आ" : "ा";
    else if (c === "ا" || c === "أ") out += first ? "अ" : "ा";
    else if (c === "و") out += first ? "व" : "ो";
    else if (c === "ی" || c === "ي" || c === "ى") out += first ? "य" : "ी";
    else if (c === "ے") out += first ? "ए" : "े";
    else if (c === "ئ") out += "इ";
    else if (c === "ں") out += "ं";
    else if (c === "ہ" || c === "ه") out += last && !first ? "ा" : "ह"; // final heh is a vowel: پتہ = pata
    else if (c === "ِ") out += "ि";
    else if (c === "ُ") out += "ु";
    else if ("ءعَّْ".includes(c)) out += "";
    else if (URDU_PUNCT[c]) out += URDU_PUNCT[c];
    else out += URDU[c] ?? c;
  });
  return out;
}

/**
 * Tamil has one letter each for k/g, t/d, p/b, c/s; how it sounds follows a rule: voiced between vowels
 * and after a nasal (மண்டிதீப் = Mandideep, நம்பர் = number), voiceless at the start of a word or doubled.
 */
const TAMIL_VOICED: Record<string, string> = { க: "ग", ச: "स", ட: "ड", த: "द", ப: "ब" };
const TAMIL_AFTER_NASAL: Record<string, string> = { க: "ग", ச: "ज", ட: "ड", த: "द", ப: "ब" };
const TAMIL_NASAL = new Set(["ங", "ஞ", "ண", "ந", "ம", "ன"]);
const TAMIL_VIRAMA = "்";
const TAMIL_VOWEL_OR_CONSONANT = /[அ-ஔக-ஹா-ௌ]/;

function tamilVoicing(chars: string[], i: number): string | null {
  const c = chars[i];
  // Not with a vowel-less mark after it: word-final or doubled stays voiceless (தீப் = deep).
  if (!TAMIL_VOICED[c] || chars[i + 1] === TAMIL_VIRAMA) return null;
  const prev = chars[i - 1];
  if (prev && TAMIL_VOWEL_OR_CONSONANT.test(prev)) return TAMIL_VOICED[c];
  if (prev === TAMIL_VIRAMA && TAMIL_NASAL.has(chars[i - 2])) return TAMIL_AFTER_NASAL[c];
  return null;
}

const INDIC_RE = /[ঀ-ൿ]/;
const URDU_RE = /[؀-ۿ]/;
const DIGITS_RE = /[٠-٩۰-۹]/g;

/** Converts one word (or punctuation-attached word) to Devanagari; others are returned unchanged. */
function convertWord(word: string): string {
  let w = word;
  if (URDU_RE.test(w)) w = urduWord(w.replace(DIGITS_RE, (d) => String((d.codePointAt(0)! & 0xf) % 10)));
  if (INDIC_RE.test(w)) {
    const chars = Array.from(w.normalize("NFC"));
    w = chars.map((c, i) => tamilVoicing(chars, i) ?? indicChar(c)).join("");
  }
  // Word-final halant (Telugu/Tamil/Kannada/Malayalam write it; Hindi does not).
  return w.normalize("NFC").replace(/्+(?=$|[^ऀ-ॣ०-ॿ])/g, "");
}

export type CommonScript = {
  /** The text with every Indian script in Devanagari. */
  text: string;
  /** True when some of it was in another Indian script or Urdu (its Devanagari is then a guess). */
  converted: boolean;
  /** Converted word → the word as heard, to show unplaced words in the speaker's own script. */
  original: Map<string, string>;
};

const edge = (w: string) => w.replace(/^[^\p{L}\p{M}\p{N}+]+|[^\p{L}\p{M}\p{N}]+$/gu, "");

export function toCommonScript(text: string): CommonScript {
  const original = new Map<string, string>();
  let converted = false;
  // Spelled-out GST / PIN code in Urdu are several words; join them first.
  const pre = text.replace(/جی\s*ایس\s*ٹی/g, " GST ").replace(/پن\s*کوڈ/g, " pincode ");
  const out = pre
    .split(/(\s+)/)
    .map((w) => {
      if (/^\s*$/.test(w) || (!INDIC_RE.test(w) && !URDU_RE.test(w))) return w;
      converted = true;
      const c = convertWord(w);
      original.set(edge(c), edge(w));
      return c;
    })
    .join("");
  return { text: out, converted, original };
}

/** A word still in a script the parser does not know (after conversion): never used as a name. */
export const UNKNOWN_SCRIPT_RE = /[^\p{Script=Latin}\p{Script=Devanagari}\p{Script=Common}\p{Script=Inherited}]/u;
