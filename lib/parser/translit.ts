/**
 * Small Roman ⇄ Devanagari converter for names (customer, site, receiver), so a customer added in
 * Hinglish also gets a Hindi spelling (and the reverse when it is dictated in Hindi). Hindi has no
 * single Roman spelling, so the result is a good first guess, always shown for editing:
 * "Gupta Traders" → "गुप्ता ट्रेडर्स", "Mohan Gupta" → "मोहन गुप्ता", "मंडीदीप" → "Mandidip".
 * Common English business words use a fixed spelling. Pure functions, safe in the browser.
 */

const WORDS: Record<string, string> = {
  traders: "ट्रेडर्स", trader: "ट्रेडर", trading: "ट्रेडिंग", builders: "बिल्डर्स", builder: "बिल्डर",
  constructions: "कंस्ट्रक्शन्स", construction: "कंस्ट्रक्शन", infra: "इंफ्रा", infrastructure: "इंफ्रास्ट्रक्चर",
  enterprises: "एंटरप्राइजेज", enterprise: "एंटरप्राइज", industries: "इंडस्ट्रीज", industrial: "इंडस्ट्रियल",
  company: "कंपनी", developers: "डेवलपर्स", developer: "डेवलपर", projects: "प्रोजेक्ट्स", project: "प्रोजेक्ट",
  road: "रोड", nagar: "नगर", colony: "कॉलोनी", city: "सिटी", market: "मार्केट", plaza: "प्लाज़ा", site: "साइट",
  area: "एरिया", estate: "एस्टेट", park: "पार्क", phase: "फेज़", sector: "सेक्टर", bypass: "बायपास",
  highway: "हाईवे", supplies: "सप्लाईज़", supply: "सप्लाई", materials: "मटेरियल्स", material: "मटेरियल",
  cement: "सीमेंट", steel: "स्टील", homes: "होम्स", realty: "रियल्टी", group: "ग्रुप", and: "एंड",
  ltd: "लिमिटेड", limited: "लिमिटेड", pvt: "प्राइवेट", private: "प्राइवेट", brothers: "ब्रदर्स", sons: "संस",
  new: "न्यू", tower: "टावर", towers: "टावर्स", residency: "रेसीडेंसी", mall: "मॉल", hospital: "हॉस्पिटल",
  school: "स्कूल", office: "ऑफिस", factory: "फैक्ट्री", plant: "प्लांट", infratech: "इंफ्राटेक", stone: "स्टोन",
  crusher: "क्रशर", minerals: "मिनरल्स", agency: "एजेंसी", agencies: "एजेंसीज़", corporation: "कॉर्पोरेशन",
  // Common surnames, first names and places in MP whose vowels the rules would guess wrong.
  yadav: "यादव", verma: "वर्मा", sharma: "शर्मा", mishra: "मिश्रा", dixit: "दीक्षित", tiwari: "तिवारी", rathore: "राठौर", agarwal: "अग्रवाल", aggarwal: "अग्रवाल", khan: "खान",
  ram: "राम", shree: "श्री", shri: "श्री", sri: "श्री", kumar: "कुमार", singh: "सिंह", patel: "पटेल", pandey: "पांडे",
  dubey: "दुबे", thakur: "ठाकुर", rajput: "राजपूत", malviya: "मालवीय", prasad: "प्रसाद", sahu: "साहू", soni: "सोनी",
  chouhan: "चौहान", chauhan: "चौहान", raghuvanshi: "रघुवंशी", jat: "जाट", rawat: "रावत", tomar: "तोमर",
  kushwaha: "कुशवाहा", ahirwar: "अहिरवार", lodhi: "लोधी", meena: "मीणा", baghel: "बघेल", bhai: "भाई", ji: "जी",
  bhopal: "भोपाल", indore: "इंदौर", dewas: "देवास", sehore: "सीहोर", ujjain: "उज्जैन", nagpur: "नागपुर",
  jabalpur: "जबलपुर", gwalior: "ग्वालियर", mandideep: "मंडीदीप", hoshangabad: "होशंगाबाद", kolar: "कोलार",
  vidisha: "विदिशा", raisen: "रायसेन", itarsi: "इटारसी", pithampur: "पीथमपुर", ratlam: "रतलाम", sagar: "सागर",
};
const REVERSE: Record<string, string> = Object.fromEntries(Object.entries(WORDS).reverse().map(([en, hi]) => [hi, en]));

// ── Roman → Devanagari ──────────────────────────────────────────────────────────────────────────

const CONSONANTS: [string, string][] = [
  ["chh", "छ"], ["ksh", "क्ष"], ["shr", "श्र"], ["gy", "ज्ञ"],
  ["kh", "ख"], ["gh", "घ"], ["ch", "च"], ["jh", "झ"], ["th", "थ"], ["dh", "ध"], ["ph", "फ"], ["bh", "भ"], ["sh", "श"],
  ["k", "क"], ["g", "ग"], ["j", "ज"], ["t", "त"], ["d", "द"], ["n", "न"], ["p", "प"], ["f", "फ"], ["b", "ब"],
  ["m", "म"], ["y", "य"], ["r", "र"], ["l", "ल"], ["v", "व"], ["w", "व"], ["s", "स"], ["h", "ह"],
  ["c", "क"], ["q", "क"], ["x", "क्स"], ["z", "ज़"],
];
/** [roman, independent letter, vowel sign]; "a" has no sign (inherent vowel). */
const VOWELS: [string, string, string][] = [
  ["aa", "आ", "ा"], ["ai", "ऐ", "ै"], ["au", "औ", "ौ"], ["ou", "औ", "ौ"], ["ee", "ई", "ी"], ["ii", "ई", "ी"],
  ["oo", "ऊ", "ू"], ["uu", "ऊ", "ू"], ["a", "अ", ""], ["i", "इ", "ि"], ["u", "उ", "ु"], ["e", "ए", "े"], ["o", "ओ", "ो"],
];
/** Word-final short vowels in Hinglish names are usually long: Gupta, Joshi, Pappu. */
const FINAL_LONG: Record<string, string> = { a: "ा", i: "ी", u: "ू" };
const HALANT = "्";

type Unit = { kind: "c"; dev: string; roman: string } | { kind: "v"; roman: string; full: string; sign: string } | { kind: "x"; text: string };

function romanUnits(word: string): Unit[] {
  const out: Unit[] = [];
  let i = 0;
  while (i < word.length) {
    const rest = word.slice(i);
    const v = VOWELS.find(([r]) => rest.startsWith(r));
    if (v) {
      out.push({ kind: "v", roman: v[0], full: v[1], sign: v[2] });
      i += v[0].length;
      continue;
    }
    const c = CONSONANTS.find(([r]) => rest.startsWith(r));
    if (c) {
      out.push({ kind: "c", dev: c[1], roman: c[0] });
      i += c[0].length;
      continue;
    }
    out.push({ kind: "x", text: word[i] });
    i++;
  }
  return out;
}

function wordToDevanagari(word: string): string {
  const lower = word.toLowerCase();
  if (WORDS[lower]) return WORDS[lower];
  if (!/[a-z]/.test(lower)) return word;
  const units = romanUnits(lower);
  // One-syllable words with "a" are usually long: Ram → राम, Lal → लाल, Das → दास.
  if (units.length === 3 && units[0].kind === "c" && units[1].kind === "v" && units[1].roman === "a" && units[2].kind === "c") {
    return units[0].dev + "ा" + units[2].dev;
  }
  let out = "";
  units.forEach((u, k) => {
    const next = units[k + 1];
    const isLast = k === units.length - 1;
    if (u.kind === "x") {
      out += u.text;
    } else if (u.kind === "v") {
      const prev = units[k - 1];
      if (prev?.kind === "c") out += isLast && u.roman in FINAL_LONG && units.length > 2 ? FINAL_LONG[u.roman] : u.sign;
      else out += u.full;
    } else if (u.roman === "n" && next?.kind === "c" && k > 0) {
      out += "ं"; // n before a consonant inside a word: Mandideep → मंडीदीप-like
    } else {
      out += u.dev;
      if (next?.kind === "c") out += HALANT;
    }
  });
  return out;
}

/** "Gupta Traders" → "गुप्ता ट्रेडर्स". Words already in Devanagari are kept: "श्रीधाम Traders" → "श्रीधाम ट्रेडर्स". */
export function toDevanagari(text: string): string {
  return text
    .trim()
    .split(/(\s+)/)
    .map((w) => (/\s/.test(w) ? w : w.split(/([^A-Za-z]+)/).map((p) => (/^[A-Za-z]+$/.test(p) ? wordToDevanagari(p) : p)).join("")))
    .join("");
}

// ── Devanagari → Roman ──────────────────────────────────────────────────────────────────────────

const D_CONS: Record<string, string> = {
  क: "k", ख: "kh", ग: "g", घ: "gh", ङ: "n", च: "ch", छ: "chh", ज: "j", झ: "jh", ञ: "n", ट: "t", ठ: "th", ड: "d", ढ: "dh", ण: "n",
  त: "t", थ: "th", द: "d", ध: "dh", न: "n", प: "p", फ: "ph", ब: "b", भ: "bh", म: "m", य: "y", र: "r", ल: "l", व: "v", श: "sh",
  ष: "sh", स: "s", ह: "h", ळ: "l",
};
const D_VOWEL: Record<string, string> = { अ: "a", आ: "aa", इ: "i", ई: "ee", उ: "u", ऊ: "oo", ए: "e", ऐ: "ai", ओ: "o", औ: "au", ऋ: "ri", ऑ: "o" };
const D_SIGN: Record<string, string> = { "ा": "a", "ि": "i", "ी": "ee", "ु": "u", "ू": "oo", "े": "e", "ै": "ai", "ो": "o", "ौ": "au", "ृ": "ri", "ॉ": "o" };

function wordToRoman(word: string): string {
  const w = word.normalize("NFC").replace(/़/g, "");
  if (REVERSE[w]) return REVERSE[w];
  const chars = Array.from(w);
  let out = "";
  chars.forEach((ch, k) => {
    const next = chars[k + 1];
    if (D_CONS[ch]) {
      out += D_CONS[ch];
      const hasSign = next !== undefined && (next in D_SIGN || next === "्");
      const isLast = k === chars.length - 1 || (next !== undefined && (next === "ं" || next === "ँ") && k + 2 === chars.length);
      if (!hasSign && !isLast) out += "a";
    } else if (D_SIGN[ch]) out += k === chars.length - 1 && (ch === "ी" || ch === "ू") ? (ch === "ी" ? "i" : "u") : D_SIGN[ch]; // Joshi, Pappu
    else if (D_VOWEL[ch]) out += D_VOWEL[ch];
    else if (ch === "ं" || ch === "ँ") out += /^[pbm]/.test(D_CONS[next ?? ""] ?? "") ? "m" : "n";
    else if (ch === "ः") out += "h";
    else if (ch === "्") out += "";
    else out += ch;
  });
  return out;
}

const titleCase = (s: string) => s.replace(/(^|[\s(/-])([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase());

/** "मोहन गुप्ता" → "Mohan Gupta". Roman words are kept: "श्रीधाम Traders" → "Shreedham Traders". */
export function toRoman(text: string): string {
  if (!/[ऀ-ॿ]/.test(text)) return text.trim();
  return titleCase(
    text
      .trim()
      .split(/(\s+)/)
      .map((w) => (/\s/.test(w) ? w : wordToRoman(w)))
      .join(""),
  );
}
