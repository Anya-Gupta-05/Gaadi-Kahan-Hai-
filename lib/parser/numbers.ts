/**
 * Section 8.2 — numbers in speech.
 *
 * tagNumbers() turns a token list into words and numbers:
 *   ["mp","20","3333","sattar","mm","saade","18","ton"] → word mp, 20, 3333, 70, word mm, 18.5, word ton
 * Handles digits ("30.2"), Hindi number words 0–100 in Roman and Devanagari with spelling
 * variants (edit distance ≤ 1 when the next word is a unit), English words, fractions (saade,
 * sawa, paune, dedh, dhai), hundreds/thousands ("do sau" = 200), decimals ("point do"), and
 * digit-by-digit speech for truck numbers ("teen teen teen teen", "double three double three").
 */
import { KILO_WORDS, MM_WORDS, QUINTAL_WORDS, RATE_WORDS, RUPEE_AFTER, RUPEE_BEFORE, STOPWORDS, TON_WORDS } from "./lexicon";
import { normalize } from "./normalize";
import { cpLength, levenshtein, matchKey } from "./text";

// value followed by its spellings
const ROMAN_HINDI = `
0 shunya shoonya sunya shuny
1 ek ik ekk
2 do
3 teen tin
4 char chaar chaar
5 paanch panch paach panj
6 chhah chhe chah chhay chhai che chheh chhah
7 saat sat
8 aath aat ath
9 nau
10 das dus dass
11 gyarah gyara gyaarah gyaraa gyarha
12 barah bara baarah baara barha
13 terah tera tehra
14 chaudah chauda chouda chodah chaudha
15 pandrah pandra pundra pandhrah pandhra
16 solah sola solha
17 satrah satra sattrah sattra
18 atharah athara attharah athaara atharaa athaarah
19 unnis unees unnees unis
20 bees bis
21 ikkis ikkees ekkis ikis
22 baais bais baees bayees baaees baayees
23 teis teees teyis teiss teyees taees
24 chaubis chaubees chobis chaubbis chobees
25 pachchis pachis pachees pacchis pachhis pachchees
26 chhabbis chabbis chhabbees chabees chhabees
27 sattais sattaees sataees sattaayis sattaeis
28 atthais athais atthaees athaees atthaayis
29 untis unatees untees unatis
30 tees tis
31 iktis iktees ikattis ikatees
32 battis battees batis
33 tetis taintees taintis tentis taintis
34 chautis chauntees chontis chautees chauntis
35 paintis paintees pentis
36 chhattis chattis chhattees chattees
37 saintis saintees sentis
38 adtis adtees artis ardtis adhtis artees
39 untalis untaalis unchalis unatalees untalees
40 chalis chaalis chaalees chalees chaalis
41 iktalis iktaalis iktalees
42 bayalis bayaalis bayalees
43 taitalis tentalis taitaalis taintalis
44 chavalis chauvalis chawalis chumalis chauwalis
45 paintalis pentalis paintaalis
46 chhiyalis chiyalis chhiyaalis
47 saintalis sentalis saintaalis
48 adtalis artalis adtaalis
49 unchas unanchas
50 pachas pachaas pachaas pacchas
51 ikyavan ikkyavan ikyawan ikkyawan
52 bavan baawan bawan baavan
53 tirpan tirepan
54 chauvan chauwan
55 pachpan
56 chhappan chappan
57 sattavan sattawan
58 athavan atthawan athawan atthavan
59 unsath unsaath
60 saath sath
61 iksath iksaath ikshath ekshath iksat iksadh iksaat
62 basath baasath baasaath
63 tirsath tirsaath tresath
64 chausath chausaath chausat chaunsath
65 painsath painsaath
66 chhiyasath chiyasath chhiyaasath
67 sadsath sarsath sadsaath
68 adsath arsath adsaath
69 unhattar unahattar
70 sattar sattr sattur satar
71 ikhattar ikahattar
72 bahattar bahattar
73 tihattar
74 chauhattar
75 pachhattar pachattar
76 chhihattar chihattar
77 sathattar satattar sathhattar
78 athattar athhattar
79 unasi unaasi unyasi
80 assi asi
81 ikyasi ikyaasi
82 bayasi bayaasi
83 tirasi tiraasi
84 chaurasi chauraasi
85 pachasi pachaasi
86 chhiyasi chhiyaasi
87 sattasi sattaasi
88 athasi atthasi atthaasi
89 navasi nawasi navaasi
90 nabbe nabe nave nabbey
91 ikyanve ikyaanave ikyanave
92 baanve bannave baanave
93 tiranve tiraanave
94 chauranve chauraanave
95 pachanve pachaanave
96 chhiyanve chhiyaanave
97 sattanve sattaanave
98 atthanve atthaanave
99 ninyanve ninyaanave
100 sau
`;

const DEVANAGARI_HINDI = `
0 शून्य
1 एक
2 दो
3 तीन
4 चार
5 पांच पाँच पाच
6 छह छः छै छे
7 सात
8 आठ
9 नौ
10 दस
11 ग्यारह
12 बारह
13 तेरह
14 चौदह
15 पंद्रह पन्द्रह
16 सोलह
17 सत्रह
18 अठारह
19 उन्नीस
20 बीस
21 इक्कीस
22 बाईस
23 तेईस
24 चौबीस
25 पच्चीस
26 छब्बीस
27 सत्ताईस
28 अट्ठाईस अठाईस
29 उनतीस
30 तीस
31 इकतीस
32 बत्तीस
33 तैंतीस
34 चौंतीस चौतीस
35 पैंतीस
36 छत्तीस
37 सैंतीस
38 अड़तीस
39 उनतालीस
40 चालीस
41 इकतालीस
42 बयालीस
43 तैंतालीस
44 चवालीस चौवालीस
45 पैंतालीस
46 छियालीस
47 सैंतालीस
48 अड़तालीस
49 उनचास
50 पचास
51 इक्यावन
52 बावन
53 तिरपन
54 चौवन
55 पचपन
56 छप्पन
57 सत्तावन
58 अट्ठावन
59 उनसठ
60 साठ
61 इकसठ
62 बासठ
63 तिरसठ
64 चौंसठ
65 पैंसठ
66 छियासठ
67 सड़सठ
68 अड़सठ
69 उनहत्तर
70 सत्तर
71 इकहत्तर
72 बहत्तर
73 तिहत्तर
74 चौहत्तर
75 पचहत्तर
76 छिहत्तर
77 सतहत्तर
78 अठहत्तर
79 उन्यासी उनासी
80 अस्सी
81 इक्यासी
82 बयासी
83 तिरासी
84 चौरासी
85 पचासी
86 छियासी
87 सत्तासी
88 अट्ठासी
89 नवासी
90 नब्बे
91 इक्यानवे
92 बानवे
93 तिरानवे
94 चौरानवे
95 पंचानवे पचानवे
96 छियानवे
97 सत्तानवे
98 अट्ठानवे
99 निन्यानवे
100 सौ
`;

const ENGLISH_UNITS = [
  "zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve",
  "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen",
];
const ENGLISH_TENS: Record<string, number> = {
  twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};

function parseTable(table: string): [string, number][] {
  return table
    .trim()
    .split("\n")
    .flatMap((line) => {
      const [value, ...words] = line.trim().split(/\s+/);
      return words.map((w) => [matchKey(w), Number(value)] as [string, number]);
    });
}

/** Every number word → value. */
const WORD_VALUE = new Map<string, number>([
  ...parseTable(ROMAN_HINDI),
  ...parseTable(DEVANAGARI_HINDI),
  ...ENGLISH_UNITS.map((w, i) => [w, i] as [string, number]),
  ...Object.entries(ENGLISH_TENS),
  ["hundred", 100],
]);

/** Words for 0–9 only, used for digit-by-digit speech. */
const DIGIT_WORD = new Map<string, string>(
  [...WORD_VALUE].filter(([w, v]) => v <= 9 && w !== "sau").map(([w, v]) => [w, String(v)]),
);

/** Number words long enough for fuzzy matching (edit distance ≤ 1). */
const FUZZY_WORDS = [...WORD_VALUE].filter(([w]) => cpLength(w) >= 4);

const kset = (words: string[]) => new Set(words.map(matchKey));
const FRACTION_PREFIX = new Map<string, number>([
  ...["saade", "saadhe", "sade", "sadhe", "saare", "साढ़े", "साढे"].map((w) => [matchKey(w), 0.5] as [string, number]),
  ...["sawa", "sava", "savaa", "sawaa", "सवा"].map((w) => [matchKey(w), 0.25] as [string, number]),
  ...["paune", "pone", "paun", "paone", "पौने"].map((w) => [matchKey(w), -0.25] as [string, number]),
]);
const STANDALONE = new Map<string, number>([
  ...["dedh", "derh", "dedhh", "डेढ़", "डेढ"].map((w) => [matchKey(w), 1.5] as [string, number]),
  ...["dhai", "dhaai", "adhai", "adhaai", "ढाई", "अढ़ाई", "अढाई"].map((w) => [matchKey(w), 2.5] as [string, number]),
  ...["aadha", "adha", "आधा"].map((w) => [matchKey(w), 0.5] as [string, number]),
]);
const HUNDRED = kset(["sau", "सौ", "hundred"]);
const THOUSAND = kset(["hazaar", "hazar", "hajar", "hajaar", "हज़ार", "हजार", "thousand"]);
const POINT = kset(["point", "dashamlav", "दशमलव", "प्वाइंट"]);
const DOUBLE = kset(["double", "dabal", "डबल"]);
const TRIPLE = kset(["triple", "tripal", "ट्रिपल"]);

/** Words after which a misspelt number word is still read as a number. */
const CONTEXT_AFTER = new Set([...TON_WORDS, ...KILO_WORDS, ...QUINTAL_WORDS, ...MM_WORDS, ...RUPEE_AFTER, ...HUNDRED, ...THOUSAND]);
const CONTEXT_BEFORE = new Set([...FRACTION_PREFIX.keys(), ...RUPEE_BEFORE, ...RATE_WORDS]);

export type WordTok = { kind: "word"; text: string; start: number; end: number };
export type NumTok = {
  kind: "num";
  text: string;
  value: number;
  /** Exact digit string when spoken/typed as digits ("09", "3333"); null for computed values. */
  digits: string | null;
  start: number;
  end: number;
};
export type Tok = WordTok | NumTok;

const DIGITS_RE = /^\d+(\.\d+)?$/;

/** Value of a single number word (or digit string), or null. */
export function wordValue(word: string, allowFuzzy = false): number | null {
  if (DIGITS_RE.test(word)) return Number(word);
  const v = WORD_VALUE.get(word);
  if (v !== undefined) return v;
  if (!allowFuzzy || STOPWORDS.has(word) || cpLength(word) < 4) return null;
  let found: number | null = null;
  for (const [w, value] of FUZZY_WORDS) {
    if (Math.abs(cpLength(w) - cpLength(word)) > 1) continue;
    if (levenshtein(word, w) <= 1) {
      if (found !== null && found !== value) return null; // ambiguous misspelling
      found = value;
    }
  }
  return found;
}

const fuzzyContext = (words: string[], j: number) =>
  CONTEXT_AFTER.has(words[j + 1] ?? "") || CONTEXT_BEFORE.has(words[j - 1] ?? "");

/** A plain number (0–100 word, English compound, or digits) at j. Not sau/hazaar alone. */
function parseBase(words: string[], j: number): { value: number; len: number } | null {
  const w = words[j];
  if (w === undefined || HUNDRED.has(w) || THOUSAND.has(w)) return null;
  if (w in ENGLISH_TENS) {
    const unit = ENGLISH_UNITS.indexOf(words[j + 1] ?? "");
    if (unit >= 1 && unit <= 9) return { value: ENGLISH_TENS[w] + unit, len: 2 };
  }
  const v = wordValue(w, fuzzyContext(words, j));
  return v === null ? null : { value: v, len: 1 };
}

/** Digit-by-digit speech: "teen teen teen teen", "double three double three", "triple three three". */
function parseDigitSequence(words: string[], i: number): { digits: string; len: number } | null {
  let digits = "";
  let groups = 0;
  let usedRepeat = false;
  let j = i;
  while (j < words.length) {
    const w = words[j];
    const next = DIGIT_WORD.get(words[j + 1] ?? "");
    if (DOUBLE.has(w) && next !== undefined) {
      digits += next.repeat(2);
      j += 2;
      groups++;
      usedRepeat = true;
    } else if (TRIPLE.has(w) && next !== undefined) {
      digits += next.repeat(3);
      j += 2;
      groups++;
      usedRepeat = true;
    } else if (DIGIT_WORD.has(w)) {
      digits += DIGIT_WORD.get(w);
      j++;
      groups++;
    } else break;
  }
  if (!usedRepeat && groups < 2) return null;
  const after = words[j] ?? "";
  // "do teen ton" is "2–3 tons", not 23; "do sau" is 200.
  if (!usedRepeat && groups === 2 && (CONTEXT_AFTER.has(after) || HUNDRED.has(after))) return null;
  if (HUNDRED.has(after) || THOUSAND.has(after)) return null;
  return { digits, len: j - i };
}

/** A full spoken number at i: [fraction] base [sau [base]] [hazaar ...] [point digits]. */
function parseCompound(words: string[], i: number): { value: number; len: number; digits: string | null } | null {
  const w = words[i];
  let value: number;
  let j: number;
  const prefix = FRACTION_PREFIX.get(w);
  if (prefix !== undefined) {
    const base = parseBase(words, i + 1);
    if (!base) return null;
    value = base.value + prefix;
    j = i + 1 + base.len;
  } else if (STANDALONE.has(w)) {
    value = STANDALONE.get(w)!;
    j = i + 1;
  } else if (HUNDRED.has(w)) {
    value = 1;
    j = i; // "sau" alone = 100, handled by the multiplier below
  } else {
    const base = parseBase(words, i);
    if (!base) return null;
    value = base.value;
    j = i + base.len;
  }

  if (HUNDRED.has(words[j] ?? "")) {
    value *= 100;
    j++;
    const rest = parseBase(words, j);
    if (rest && rest.value < 100) {
      value += rest.value;
      j += rest.len;
    }
  }
  if (THOUSAND.has(words[j] ?? "")) {
    value *= 1000;
    j++;
    const rest = parseCompound(words, j);
    if (rest && rest.value < 1000) {
      value += rest.value;
      j += rest.len;
    }
  }
  if (POINT.has(words[j] ?? "")) {
    let decimals = "";
    let k = j + 1;
    while (k < words.length) {
      const d = DIGIT_WORD.get(words[k]) ?? (/^\d+$/.test(words[k]) ? words[k] : undefined);
      if (d === undefined) break;
      decimals += d;
      k++;
    }
    if (decimals) {
      value = Math.trunc(value) + Number(`0.${decimals}`);
      j = k;
    }
  }
  const digits = j === i + 1 && /^\d+$/.test(w) ? w : null;
  return { value, len: j - i, digits };
}

/** Splits tokens into words and numbers. Token indices in start/end refer to the input array. */
export function tagNumbers(words: string[]): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < words.length) {
    const seq = parseDigitSequence(words, i);
    if (seq) {
      out.push({ kind: "num", text: words.slice(i, i + seq.len).join(" "), value: Number(seq.digits), digits: seq.digits, start: i, end: i + seq.len });
      i += seq.len;
      continue;
    }
    const num = parseCompound(words, i);
    if (num && num.len > 0) {
      out.push({ kind: "num", text: words.slice(i, i + num.len).join(" "), value: roundTo(num.value, 3), digits: num.digits, start: i, end: i + num.len });
      i += num.len;
      continue;
    }
    out.push({ kind: "word", text: words[i], start: i, end: i + 1 });
    i++;
  }
  return out;
}

export const roundTo = (n: number, places: number): number => {
  const f = 10 ** places;
  return Math.round(n * f) / f;
};

/** Convenience for tests and callers: the first number in a phrase, or null. */
export function parseNumber(text: string): number | null {
  const first = tagNumbers(normalize(text).tokens).find((t) => t.kind === "num");
  return first && first.kind === "num" ? first.value : null;
}

/** Convenience: the digit string of the first number (for truck numbers), or null. */
export function parseDigits(text: string): string | null {
  const first = tagNumbers(normalize(text).tokens).find((t) => t.kind === "num");
  if (!first || first.kind !== "num") return null;
  return first.digits ?? (Number.isInteger(first.value) ? String(first.value) : null);
}
