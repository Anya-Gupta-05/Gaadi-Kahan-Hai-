/**
 * Section 8.3 — finding customers, sites, drivers, materials, trucks, quantities, rates and
 * times in a token list. Pure: master data comes in through the Catalog argument.
 *
 * Every mention is collected in order of appearance; callers take the LAST one of each kind,
 * which implements "corrections: the last value wins" (section 8.2).
 */
import type { Catalog } from "../types";
import {
  BAG_TONS,
  BAG_WORDS,
  BAJE_WORDS,
  CORRECTION_MARKERS,
  DAY_WORDS,
  GITTI_WORDS,
  KE_WORDS,
  KI_WORDS,
  KILO_WORDS,
  MM_WORDS,
  PART_OF_DAY,
  PER_WORDS,
  QUINTAL_WORDS,
  RATE_WORDS,
  RUPEE_AFTER,
  STEEL_WORDS,
  RUPEE_BEFORE,
  SERIES_STOP,
  STOPWORDS,
  TON_WORDS,
  WALI_WORDS,
} from "./lexicon";
import { aliasTokens } from "./normalize";
import { roundTo, tagNumbers, type NumTok, type Tok } from "./numbers";
import { cpLength, jaroWinkler, levenshtein } from "./text";

export type EntityKind = "customer" | "site" | "driver" | "material" | "truck";

/** One mention in the text. `ids` has several entries when the mention is ambiguous. */
export type Mention = {
  kind: EntityKind;
  ids: string[];
  /** false when found by fuzzy matching (the card shows the correction). */
  exact: boolean;
  /** The words as heard. */
  heard: string;
  start: number;
  end: number;
};

export type NumMention = { value: number; start: number; end: number; heard: string };

export type Extraction = {
  toks: Tok[];
  mentions: Mention[];
  /** A full truck number that matches no truck ("MP 20 9999"). */
  unknownTruck: string | null;
  quantities: NumMention[];
  rates: NumMention[];
  expectedAt: string | null;
  /** Numbers not used by anything else, in order. */
  bare: NumMention[];
};

// ── Alias index (cached per catalog object) ──────────────────────────────────

type Alias = { kind: Exclude<EntityKind, "truck">; id: string; tokens: string[] };
const indexCache = new WeakMap<Catalog, Alias[]>();

function aliasIndex(catalog: Catalog): Alias[] {
  const cached = indexCache.get(catalog);
  if (cached) return cached;
  const list: Alias[] = [];
  const add = (kind: Alias["kind"], id: string, names: string[]) => {
    const seen = new Set<string>();
    for (const name of names) {
      const tokens = aliasTokens(name);
      const key = tokens.join(" ");
      if (!tokens.length || seen.has(key)) continue;
      seen.add(key);
      // Material aliases with numbers ("70 mm", "sattar ki gitti") are handled by the size rule.
      if (kind === "material" && tagNumbers(tokens).some((t) => t.kind === "num")) continue;
      list.push({ kind, id, tokens });
    }
  };
  for (const c of catalog.customers) add("customer", c.id, [c.name, c.nameHi, ...c.aliases]);
  for (const s of catalog.sites) add("site", s.id, [s.name, s.nameHi, ...s.aliases]);
  for (const d of catalog.drivers) add("driver", d.id, [d.name, d.nameHi, ...d.aliases]);
  for (const m of catalog.materials) add("material", m.id, [m.name, m.nameHi, ...m.aliases]);
  indexCache.set(catalog, list);
  return list;
}

/**
 * Fuzzy word match (section 8.3): Jaro-Winkler ≥ 0.88 or edit distance ≤ 2, only for words longer
 * than 4 letters, never for common words, and the first letter must agree (speech-to-text
 * rarely gets the first sound wrong; this keeps "Rakesh" from matching "Mahesh").
 */
export function fuzzyWordMatch(heard: string, alias: string): boolean {
  if (heard === alias) return true;
  if (STOPWORDS.has(heard) || cpLength(heard) <= 4 || cpLength(alias) <= 4) return false;
  if (Array.from(heard)[0] !== Array.from(alias)[0]) return false;
  return levenshtein(heard, alias) <= 2 || jaroWinkler(heard, alias) >= 0.88;
}

/** Alias mentions: exact first, then fuzzy; overlapping mentions resolved longest-first. */
function matchAliases(toks: Tok[], used: Set<number>, catalog: Catalog): Mention[] {
  type Group = Mention & { len: number };
  const groups = new Map<string, Group>();
  for (const alias of aliasIndex(catalog)) {
    const L = alias.tokens.length;
    for (let i = 0; i + L <= toks.length; i++) {
      const window = toks.slice(i, i + L);
      if (window.some((t, k) => t.kind !== "word" || used.has(i + k))) continue;
      const exact = window.every((t, k) => t.text === alias.tokens[k]);
      if (!exact && !window.every((t, k) => fuzzyWordMatch(t.text, alias.tokens[k]))) continue;
      const key = `${alias.kind}:${i}:${i + L}`;
      const g = groups.get(key);
      if (!g || (exact && !g.exact)) {
        groups.set(key, { kind: alias.kind, ids: [alias.id], exact, heard: window.map((t) => t.text).join(" "), start: i, end: i + L, len: L });
      } else if (g.exact === exact && !g.ids.includes(alias.id)) {
        g.ids.push(alias.id);
      }
    }
  }
  const sorted = [...groups.values()].sort((a, b) => b.len - a.len || Number(b.exact) - Number(a.exact) || a.start - b.start);
  const taken: Group[] = [];
  for (const g of sorted) {
    if (taken.some((t) => g.start < t.end && t.start < g.end)) continue;
    taken.push(g);
  }
  return taken.map((g) => ({ kind: g.kind, ids: g.ids, exact: g.exact, heard: g.heard, start: g.start, end: g.end }));
}

// ── Trucks (section 8.3) ─────────────────────────────────────────────────────

const intDigits = (t: NumTok): string | null => t.digits ?? (Number.isInteger(t.value) ? String(t.value) : null);

function matchTrucks(toks: Tok[], used: Set<number>, catalog: Catalog): { mentions: Mention[]; unknown: string | null } {
  const mentions: Mention[] = [];
  let unknown: string | null = null;
  const states = new Set(catalog.trucks.map((t) => t.rto.slice(0, 2).toLowerCase()));
  const heardOf = (a: number, b: number) => toks.slice(a, b).map((t) => t.text).join(" ");

  // Full or partial registration: state + RTO + [series] + number ("mp 20 ga 3333", "mp 20 3333").
  for (let k = 0; k < toks.length; k++) {
    const st = toks[k];
    const rtoTok = toks[k + 1];
    if (st.kind !== "word" || !states.has(st.text) || rtoTok?.kind !== "num") continue;
    if (!Number.isInteger(rtoTok.value) || rtoTok.value < 1 || rtoTok.value > 99) continue;
    const rto = st.text.toUpperCase() + String(rtoTok.value).padStart(2, "0");
    let j = k + 2;
    let series = "";
    const s = toks[j];
    if (s?.kind === "word" && /^[a-z]{1,3}$/.test(s.text) && !SERIES_STOP.has(s.text) && toks[j + 1]?.kind === "num") {
      series = s.text.toUpperCase();
      j++;
    }
    const numTok = toks[j];
    if (numTok?.kind !== "num") continue;
    const num = intDigits(numTok);
    if (!num || num.length > 4) continue;
    let ids = catalog.trucks.filter((t) => t.regNumber === rto + series + num).map((t) => t.id);
    if (!ids.length) ids = catalog.trucks.filter((t) => t.rto === rto && t.last4 === num).map((t) => t.id);
    for (let x = k; x <= j; x++) used.add(x);
    if (!ids.length) {
      unknown = [st.text.toUpperCase(), rto.slice(2), series, num].filter(Boolean).join(" ");
      continue;
    }
    mentions.push({ kind: "truck", ids, exact: true, heard: heardOf(k, j + 1), start: k, end: j + 1 });
  }

  // Last digits alone ("3333", "double three double three"): may match several trucks.
  for (let k = 0; k < toks.length; k++) {
    const t = toks[k];
    if (t.kind !== "num" || used.has(k)) continue;
    const num = intDigits(t);
    if (!num || num.length < 3) continue;
    const ids = catalog.trucks.filter((tr) => tr.last4 === num).map((tr) => tr.id);
    if (!ids.length) continue;
    used.add(k);
    mentions.push({ kind: "truck", ids, exact: true, heard: t.text, start: k, end: k + 1 });
  }
  return { mentions, unknown };
}

// ── Materials by size ("70 mm", "sattar ki gitti", "70 wali") ────────────────

/**
 * "70 mm", "70 wali", "sattar ki gitti", "12 mm sariya", "baarah sariya", "sariya 12 mm". A size
 * with a steel word (sariya, TMT, सरिया) is the steel bar of that size; a size alone is gitti when
 * gitti comes in that size ("10 mm" stays 10 mm gitti), else the only material of that size
 * ("12 mm" → 12 mm sariya). Steel bars are told apart by HSN 72xx.
 */
function matchMaterialSizes(toks: Tok[], used: Set<number>, catalog: Catalog): Mention[] {
  const sized = catalog.materials.filter((m) => m.sizeMm !== null);
  const isSteel = (hsn: string) => hsn.startsWith("72");
  const gitti = new Map(sized.filter((m) => !isSteel(m.hsn)).map((m) => [m.sizeMm as number, m.id]));
  const steel = new Map(sized.filter((m) => isSteel(m.hsn)).map((m) => [m.sizeMm as number, m.id]));
  const out: Mention[] = [];
  for (let k = 0; k < toks.length; k++) {
    const t = toks[k];
    if (t.kind !== "num" || used.has(k) || (!gitti.has(t.value) && !steel.has(t.value))) continue;
    const w1 = toks[k + 1]?.kind === "word" ? toks[k + 1].text : "";
    const w2 = toks[k + 2]?.kind === "word" ? toks[k + 2].text : "";
    const before = toks[k - 1]?.kind === "word" ? toks[k - 1].text : "";
    let end: number;
    let kind: "gitti" | "steel" | null = null;
    const tail = (at: number) => {
      if (GITTI_WORDS.has(toks[at]?.kind === "word" ? toks[at].text : "")) return { end: at + 1, kind: "gitti" as const };
      if (STEEL_WORDS.has(toks[at]?.kind === "word" ? toks[at].text : "")) return { end: at + 1, kind: "steel" as const };
      return { end: at, kind: null };
    };
    if (MM_WORDS.has(w1) || WALI_WORDS.has(w1)) ({ end, kind } = tail(k + 2));
    else if (GITTI_WORDS.has(w1)) ({ end, kind } = { end: k + 2, kind: "gitti" });
    else if (STEEL_WORDS.has(w1)) ({ end, kind } = { end: k + 2, kind: "steel" });
    else if (KI_WORDS.has(w1) && (GITTI_WORDS.has(w2) || STEEL_WORDS.has(w2))) ({ end, kind } = tail(k + 2));
    else continue;
    if (!kind && STEEL_WORDS.has(before)) kind = "steel"; // "sariya 12 mm"
    const id = kind === "steel" ? steel.get(t.value) : kind === "gitti" ? gitti.get(t.value) : (gitti.get(t.value) ?? steel.get(t.value));
    if (!id) continue; // "70 mm sariya": no such bar — leave it to the material question
    for (let x = k; x < end; x++) used.add(x);
    out.push({ kind: "material", ids: [id], exact: true, heard: toks.slice(k, end).map((x) => x.text).join(" "), start: k, end });
  }
  return out;
}

// ── Quantities, rates, corrections ───────────────────────────────────────────

const wordAt = (toks: Tok[], i: number): string => (toks[i]?.kind === "word" ? toks[i].text : "");
const heardRange = (toks: Tok[], a: number, b: number) => toks.slice(a, b).map((t) => t.text).join(" ");

function matchQuantities(toks: Tok[], used: Set<number>): NumMention[] {
  const out: NumMention[] = [];
  for (let k = 0; k < toks.length; k++) {
    const t = toks[k];
    if (t.kind !== "num" || used.has(k)) continue;
    const unit = wordAt(toks, k + 1);
    let value: number;
    let end = k + 2;
    if (TON_WORDS.has(unit)) {
      value = t.value;
      const kg = toks[k + 2];
      if (kg?.kind === "num" && KILO_WORDS.has(wordAt(toks, k + 3))) {
        value += kg.value / 1000; // "tees ton do sau kilo" = 30.2
        end = k + 4;
      }
    } else if (QUINTAL_WORDS.has(unit)) value = t.value / 10;
    else if (BAG_WORDS.has(unit)) value = Math.round(t.value * BAG_TONS * 1000) / 1000; // cement: 50 kg a bag
    else if (KILO_WORDS.has(unit)) value = t.value / 1000;
    else continue;
    for (let x = k; x < end; x++) used.add(x);
    out.push({ value: roundTo(value, 3), start: k, end, heard: heardRange(toks, k, end) });
  }
  return out;
}

function matchRates(toks: Tok[], used: Set<number>): NumMention[] {
  const out: NumMention[] = [];
  for (let k = 0; k < toks.length; k++) {
    const t = toks[k];
    if (t.kind !== "num" || used.has(k)) continue;
    const next = wordAt(toks, k + 1);
    const prev = wordAt(toks, k - 1);
    let start = k;
    let end = k + 1;
    if (RUPEE_AFTER.has(next)) {
      end = k + 2;
      if (PER_WORDS.has(wordAt(toks, end)) && TON_WORDS.has(wordAt(toks, end + 1))) end += 2;
      else if (TON_WORDS.has(wordAt(toks, end))) end += 1; // "61 rupaye ton"
    } else if (RUPEE_BEFORE.has(prev)) {
      start = k - 1;
      if (PER_WORDS.has(next) && TON_WORDS.has(wordAt(toks, k + 2))) end = k + 3;
    } else if (PER_WORDS.has(next) && TON_WORDS.has(wordAt(toks, k + 2))) {
      end = k + 3; // "61 per ton"
    } else if (KE_WORDS.has(next) && RATE_WORDS.has(wordAt(toks, k + 2))) {
      end = k + 3; // "61 ka rate"
    } else if (KE_WORDS.has(prev) && TON_WORDS.has(wordAt(toks, k - 2))) {
      start = k - 2; // "ton ke 61"
    } else continue;
    for (let x = k; x < end; x++) used.add(x);
    out.push({ value: t.value, start, end, heard: heardRange(toks, start, end) });
  }
  return out;
}

/** A bare number right after a correction marker takes the field of the value before it: "rate 60 sorry 61". */
function inheritCorrections(toks: Tok[], used: Set<number>, quantities: NumMention[], rates: NumMention[]): void {
  for (let k = 0; k < toks.length; k++) {
    const t = toks[k];
    if (t.kind !== "num" || used.has(k)) continue;
    let m = k - 1;
    while (m >= 0 && CORRECTION_MARKERS.has(wordAt(toks, m))) m--;
    if (m === k - 1 || m < 0) continue;
    const endsAt = (n: NumMention) => n.end === m + 1;
    const list = rates.some(endsAt) ? rates : quantities.some(endsAt) ? quantities : null;
    if (!list) continue;
    used.add(k);
    list.push({ value: t.value, start: k, end: k + 1, heard: t.text });
  }
}

// ── Time words (Asia/Kolkata, fixed +05:30) ──────────────────────────────────

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

/** Date parts of an ISO instant in Asia/Kolkata. */
export function istParts(iso: string) {
  const d = new Date(Date.parse(iso) + IST_OFFSET_MS);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate(), h: d.getUTCHours(), min: d.getUTCMinutes() };
}

/** ISO UTC for a wall-clock time in Asia/Kolkata (day overflow handled by Date.UTC). */
export function istToIso(y: number, m: number, d: number, h: number, min = 0): string {
  return new Date(Date.UTC(y, m, d, h, min) - IST_OFFSET_MS).toISOString();
}

function matchTime(toks: Tok[], used: Set<number>, nowIso: string): string | null {
  let dayOffset: number | null = null;
  let hour: number | null = null;
  let minute = 0;
  let part: number | null = null;
  for (let k = 0; k < toks.length; k++) {
    const t = toks[k];
    if (t.kind === "word") {
      if (DAY_WORDS.has(t.text)) dayOffset = DAY_WORDS.get(t.text)!;
      else if (PART_OF_DAY.has(t.text)) part = PART_OF_DAY.get(t.text)!;
    } else if (!used.has(k) && BAJE_WORDS.has(wordAt(toks, k + 1)) && t.value >= 1 && t.value < 13) {
      hour = Math.floor(t.value);
      minute = Math.round((t.value - hour) * 60); // "saade paanch baje" = 5:30
      used.add(k);
    }
  }
  if (hour !== null) {
    if (part !== null && part >= 13 && hour < 12) hour += 12; // shaam 6 baje → 18:00
    else if (part === null && hour <= 6) hour += 12; // "5 baje" with no part of day → 17:00
  } else if (part !== null) hour = part;
  if (dayOffset === null && hour === null) return null;

  const now = istParts(nowIso);
  if (hour === null) hour = 18; // a day with no time ("kal tak") → by 6 pm
  if (dayOffset === null) {
    dayOffset = hour * 60 + minute <= now.h * 60 + now.min ? 1 : 0; // time already passed today → tomorrow
  }
  return istToIso(now.y, now.m, now.d + dayOffset, hour, minute);
}

// ── Entry point ──────────────────────────────────────────────────────────────

export function extractEntities(tokens: string[], catalog: Catalog, nowIso: string): Extraction {
  const toks = tagNumbers(tokens);
  const used = new Set<number>();
  const trucks = matchTrucks(toks, used, catalog);
  const sizes = matchMaterialSizes(toks, used, catalog);
  const aliases = matchAliases(toks, used, catalog);
  for (const m of aliases) for (let x = m.start; x < m.end; x++) used.add(x);
  const expectedAt = matchTime(toks, used, nowIso);
  const quantities = matchQuantities(toks, used);
  const rates = matchRates(toks, used);
  inheritCorrections(toks, used, quantities, rates);
  const byStart = (a: { start: number }, b: { start: number }) => a.start - b.start;
  const bare = toks
    .map((t, k) => ({ t, k }))
    .filter(({ t, k }) => t.kind === "num" && !used.has(k))
    .map(({ t, k }) => ({ value: (t as NumTok).value, start: k, end: k + 1, heard: t.text }));
  return {
    toks,
    mentions: [...trucks.mentions, ...sizes, ...aliases].sort(byStart),
    unknownTruck: trucks.unknown,
    quantities: quantities.sort(byStart),
    rates: rates.sort(byStart),
    expectedAt,
    bare,
  };
}

/** Last mention of a kind (corrections: the last value wins). */
export function lastMention(ext: Extraction, kind: EntityKind): Mention | undefined {
  const list = ext.mentions.filter((m) => m.kind === kind);
  return list[list.length - 1];
}

export function mentionsOf(ext: Extraction, kind: EntityKind): Mention[] {
  return ext.mentions.filter((m) => m.kind === kind);
}
