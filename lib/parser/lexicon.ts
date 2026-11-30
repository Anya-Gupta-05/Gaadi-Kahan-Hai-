/**
 * Word lists for the rule parser (Roman + Devanagari). Everything is stored as matchKey()
 * strings, so Devanagari spelling variants (nukta, chandrabindu) match automatically.
 * Extend these lists when a real utterance is not understood.
 */
import type { ContactRole, Intent } from "../types";
import { matchKey } from "./text";

const keys = (words: string[]): Set<string> => new Set(words.map(matchKey));
/** Multi-word phrases as arrays of keys. */
const phrases = (list: string[]): string[][] => list.map((p) => p.split(/\s+/).map(matchKey));

// ── Normalisation ────────────────────────────────────────────────────────────

/** Removed everywhere (heard text and tokens). Section 8.1. */
export const FILLER_WORDS = keys([
  "um", "umm", "ummm", "uh", "uhh", "uhm", "hmm", "hm", "acha", "achha", "accha", "achchha", "toh",
  "वो", "अरे", "उम्म", "अं", "अच्छा", "तो",
]);
/** Multi-word fillers, removed before single words ("haan toh" must not read as CONFIRM). */
export const FILLER_PHRASES = phrases(["haan toh", "haan to", "han toh", "ha toh", "हाँ तो", "हां तो"]);

/** Correction markers (section 8.2). Kept in the token stream; "matlab" is hidden from `heard`. */
export const CORRECTION_MARKERS = keys([
  "nahi", "nahin", "nai", "no", "sorry", "matlab", "mean", "galat", "नहीं", "नही", "मतलब", "सॉरी", "गलत",
]);
export const HIDDEN_FROM_HEARD = keys(["matlab", "मतलब"]);

/** Honorifics removed before matching names (section 8.1). */
export const HONORIFICS = keys([
  "ji", "jee", "jii", "bhai", "bhaiya", "bhaisahab", "sahab", "saheb", "sahib", "saab", "sir",
  "जी", "भाई", "भैया", "साहब", "साब",
]);

/** Spoken forms rewritten before parsing ("एमपी" / "em pee" → "mp"). */
export const PHRASE_REWRITES: [string[], string[]][] = [
  [["em", "pee"], ["mp"]],
  [["em", "pi"], ["mp"]],
  [["m", "p"], ["mp"]],
  [["एम", "पी"], ["mp"]],
  [["एमपी"], ["mp"]],
  [["एम", "एम"], ["एमएम"]],
  [["milli", "meter"], ["mm"]],
  [["i", "mean"], ["mean"]],
].map(([from, to]) => [from.map(matchKey), to.map(matchKey)]);

// ── Units and markers ────────────────────────────────────────────────────────

export const TON_WORDS = keys(["ton", "tons", "tonne", "tonnes", "tan", "tann", "tonn", "mt", "टन", "टन्न"]);
export const QUINTAL_WORDS = keys(["quintal", "quintals", "kuntal", "kwintal", "quintel", "क्विंटल", "क्वींटल", "क्विन्टल", "कुंटल"]);
export const KILO_WORDS = keys(["kilo", "kilos", "kg", "kgs", "kilogram", "kilograms", "किलो", "केजी"]);
export const MM_WORDS = keys(["mm", "एमएम", "millimeter", "millimetre", "mili", "मिमी"]);
export const GITTI_WORDS = keys(["gitti", "giti", "gitty", "गिट्टी", "गिटी"]);
/** Steel bars: "12 mm sariya", "12 TMT", "सरिया". */
export const STEEL_WORDS = keys(["sariya", "saria", "sariye", "sariyaa", "sarya", "sariyo", "सरिया", "सरिये", "सरियो", "tmt", "steel", "स्टील", "rod", "rods", "छड़", "छड"]);
/** Cement bags of 50 kg: "200 bori cement" = 10 t. */
export const BAG_WORDS = keys(["bori", "bora", "boriyan", "boriya", "bag", "bags", "katta", "katte", "बोरी", "बोरा", "बोरियां", "बोरियाँ", "कट्टा", "कट्टे", "बैग"]);
export const BAG_TONS = 0.05;
export const WALI_WORDS = keys(["wali", "wala", "wale", "waali", "waala", "vali", "vala", "वाली", "वाला", "वाले"]);
export const KI_WORDS = keys(["ki", "ka", "की", "का"]);
export const PER_WORDS = keys(["per", "prati", "प्रति", "पर"]);
export const KE_WORDS = keys(["ke", "ka", "के", "का"]);

/** A number followed by one of these is a rate. */
export const RUPEE_AFTER = keys([
  "rupaye", "rupaiye", "rupay", "rupaye", "rupee", "rupees", "rupiya", "rupya", "rupye", "rs", "₹",
  "रुपये", "रुपए", "रूपए", "रूपये", "रुपया", "रूपया", "रु",
]);
/** A number preceded by one of these is a rate. */
export const RUPEE_BEFORE = keys(["₹", "rs", "rate", "bhav", "bhaav", "रेट", "भाव", "रु"]);
export const RATE_WORDS = keys(["rate", "रेट", "bhav", "भाव"]);

export const BAJE_WORDS = keys(["baje", "bajey", "बजे"]);
export const DAY_WORDS: Map<string, number> = new Map([
  ...["aaj", "aj", "today", "आज"].map((w) => [matchKey(w), 0] as [string, number]),
  ...["kal", "kl", "tomorrow", "कल"].map((w) => [matchKey(w), 1] as [string, number]),
  ...["parso", "parson", "parsoon", "परसों", "परसो"].map((w) => [matchKey(w), 2] as [string, number]),
]);
export const PART_OF_DAY: Map<string, number> = new Map([
  ...["subah", "subha", "subeh", "morning", "सुबह"].map((w) => [matchKey(w), 9] as [string, number]),
  ...["dopahar", "dopehar", "dupahar", "afternoon", "दोपहर"].map((w) => [matchKey(w), 13] as [string, number]),
  ...["shaam", "sham", "evening", "शाम"].map((w) => [matchKey(w), 18] as [string, number]),
  ...["raat", "rat", "night", "रात"].map((w) => [matchKey(w), 21] as [string, number]),
]);

/** Words that cannot be a truck series ("MP 20 ka 30" is not series KA). */
export const SERIES_STOP = keys(["ka", "ki", "ke", "ko", "pe", "se", "mm", "ton", "tan", "rs", "aur", "ya", "hai", "ho", "net"]);

/** Ordinal answers to a clarification (section 8.5). Value = option index. */
export const ORDINALS: Map<string, number> = new Map([
  ...["pehla", "pehle", "pahla", "pahle", "pehli", "pahli", "first", "1st", "पहला", "पहले", "पहली"].map((w) => [matchKey(w), 0] as [string, number]),
  ...["doosra", "dusra", "doosre", "dusre", "doosri", "dusri", "second", "2nd", "दूसरा", "दूसरे", "दूसरी"].map((w) => [matchKey(w), 1] as [string, number]),
  ...["teesra", "tisra", "teesre", "tisre", "teesri", "third", "3rd", "तीसरा", "तीसरे", "तीसरी"].map((w) => [matchKey(w), 2] as [string, number]),
  ...["chautha", "chotha", "fourth", "4th", "चौथा", "चौथे"].map((w) => [matchKey(w), 3] as [string, number]),
]);

// ── Intent signals (section 8.4) ─────────────────────────────────────────────

export const INTENT_SIGNALS: Partial<Record<Intent, string[][]>> = {
  CREATE_ORDER: phrases([
    "order", "ordar", "aadar", "आर्डर", "ऑर्डर", "chahiye", "chaiye", "chahie", "चाहिए", "चाहिये",
    "bhejna hai", "bhejni hai", "bhejna", "भेजना है", "supply",
  ]),
  ASSIGN_TRUCK: phrases([
    "load karo", "load kar do", "load karna", "load karwao", "load karvao", "load", "लोड", "लोड करो", "लोड कर दो",
    "chalayega", "chalaega", "chalaayega", "chalayenge", "chalaye", "चलाएगा", "चलायेगा", "pe daalo", "pe dalo",
    "par daalo", "pe daal do", "पे डालो", "पर डालो",
  ]),
  CREATE_BILL: phrases([
    "bill", "बिल", "rate", "रेट", "rupaye", "rupaiye", "rupay", "rupees", "rupee", "rs", "₹", "रुपये", "रुपए",
    "रूपए", "रूपये", "per ton", "प्रति टन", "bill banao", "bill bana do",
  ]),
  APPROVE_BILL: phrases([
    "approve", "approved", "approve karo", "अप्रूव", "pass karo", "pass kar do", "bill pass", "बिल पास", "पास करो",
    "पास कर दो",
  ]),
  DISPATCH: phrases([
    "nikal gayi", "nikal gaya", "nikal gai", "nikal gaye", "nikal gyi", "nikli", "nikla", "निकल गई", "निकल गयी",
    "निकल गया", "निकली", "ravana", "rawana", "ravaana", "रवाना", "dispatch", "dispatched", "chal di", "chal padi",
    "chali gayi", "chali gai", "chala gaya", "चल दी", "चली गई", "चली गयी", "चल पड़ी",
  ]),
  STATUS_QUERY: phrases([
    "kahan hai", "kaha hai", "kahaan hai", "kahan", "kahaan", "kidhar", "कहाँ है", "कहां है", "कहाँ", "कहां",
    "किधर", "status", "kab pahunchegi", "kab pahuchegi", "kab pohchegi", "kab tak pahunchegi", "kab aayegi",
    "kab tak", "कब पहुंचेगी", "कब पहुँचेगी", "कब तक", "kitni der", "कितनी देर", "where is",
  ]),
  REPORT_WEIGHT: phrases([
    "net", "net weight", "weight", "wajan", "vajan", "vazan", "wazan", "वजन", "वज़न", "kanta", "kaanta",
    "कांटा", "काँटा", "कांटे",
  ]),
  CONFIRM_DELIVERY: phrases([
    "maal mil gaya", "mal mil gaya", "maal mila", "माल मिल गया", "mil gaya", "मिल गया", "unload ho gaya",
    "unload", "अनलोड", "pahunch gaya maal", "maal pahunch gaya", "माल पहुंच गया", "माल पहुँच गया",
    "received", "delivered",
  ]),
  CONFIRM: phrases([
    "haan", "han", "haa", "ha", "haan ji", "हाँ", "हां", "हा", "theek hai", "thik hai", "theek", "ठीक है",
    "bhej do", "भेज दो", "ok", "okay", "okk", "ओके", "confirm", "kar do", "कर दो", "yes", "sahi hai", "सही है", "done",
  ]),
  CANCEL: phrases([
    "cancel", "cancel karo", "cancel kar do", "rehne do", "rahne do", "rehne de", "रहने दो", "mat karo", "मत करो",
    "radd", "radd karo", "रद्द", "nahi chahiye", "नहीं चाहिए", "chhodo", "chodo", "छोड़ो",
  ]),
};

/** Whole-utterance negations that cancel a pending card ("nahi"). */
export const BARE_NEGATIONS = keys(["nahi", "nahin", "no", "नहीं", "नही", "na", "ना"]);

/** "X ko mat bhejo" — partial confirmation (section 8.6). */
export const DONT_SEND = phrases(["mat bhejo", "mat bhejna", "na bhejo", "nahi bhejna", "मत भेजो", "मत भेजना", "dont send", "don't send"]);
export const ROLE_WORDS: Map<string, ContactRole> = new Map([
  ...["receiver", "reciever", "risiver", "rep", "representative", "site", "रिसीवर", "साइट"].map((w) => [matchKey(w), "RECEIVER_REP"] as [string, ContactRole]),
  ...["driver", "draivar", "ड्राइवर", "ड्राईवर"].map((w) => [matchKey(w), "DRIVER"] as [string, ContactRole]),
  ...["customer", "party", "grahak", "ग्राहक", "पार्टी"].map((w) => [matchKey(w), "CUSTOMER_MAIN"] as [string, ContactRole]),
  ...["kanta", "weighbridge", "operator", "कांटा", "कांटे"].map((w) => [matchKey(w), "WEIGHBRIDGE"] as [string, ContactRole]),
]);

// ── Words that must never be fuzzy-matched to a name or number ──────────────

const COMMON = [
  "ka", "ki", "ke", "ko", "se", "me", "mein", "pe", "par", "hai", "hain", "ho", "hua", "hui", "gaya", "gayi",
  "gai", "gaye", "tak", "aur", "ya", "wala", "wali", "wale", "site", "order", "bill", "rate", "load", "karo",
  "kar", "do", "de", "dena", "bhej", "bhejo", "truck", "gaadi", "gadi", "gari", "number", "net", "weight",
  "kanta", "maal", "mal", "mil", "mila", "abhi", "kab", "kahan", "kidhar", "kitna", "kitne", "gitti", "road",
  "subah", "shaam", "sham", "raat", "dopahar", "kal", "aaj", "parso", "chal", "chali", "chala", "chale", "chalo",
  "nikal", "nikli", "ravana", "rawana", "haan", "nahi", "theek", "thik", "sorry", "matlab", "per", "baje",
  "bhai", "sahab", "chalayega", "chahiye", "pahunchegi", "status", "dispatch", "approve", "pass", "unload",
  "wajan", "vajan", "tons", "tonne", "kilo", "quintal", "rupaye", "rupees", "saade", "sawa", "paune", "dedh",
  "dhai", "double", "triple", "point", "hazaar", "sau", "wala", "receiver", "driver", "customer", "party",
  "का", "की", "के", "को", "से", "में", "पे", "पर", "है", "हैं", "हो", "गया", "गई", "गयी", "तक", "और", "या",
  "वाला", "वाली", "वाले", "साइट", "ऑर्डर", "बिल", "रेट", "लोड", "करो", "कर", "दो", "गाड़ी", "नंबर", "वज़न",
  "कांटा", "माल", "कब", "कहां", "किधर", "गिट्टी", "रोड", "सुबह", "शाम", "रात", "दोपहर", "कल", "आज", "परसों",
  "निकल", "रवाना", "हां", "नहीं", "ठीक", "टन", "एमएम", "किलो", "बजे", "चाहिए", "चलाएगा",
];
export const STOPWORDS: Set<string> = new Set([
  ...keys(COMMON),
  ...FILLER_WORDS,
  ...CORRECTION_MARKERS,
  ...HONORIFICS,
  ...TON_WORDS,
  ...QUINTAL_WORDS,
  ...KILO_WORDS,
  ...MM_WORDS,
  ...GITTI_WORDS,
  ...WALI_WORDS,
  ...RUPEE_AFTER,
  ...BAJE_WORDS,
  ...DAY_WORDS.keys(),
  ...PART_OF_DAY.keys(),
  ...Object.values(INTENT_SIGNALS).flatMap((list) => (list ?? []).flat()),
]);
