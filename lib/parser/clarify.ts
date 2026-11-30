/**
 * Section 8.5 — clarifications, one question at a time.
 *
 * buildClarification(parsed, ctx): the next question to ask (ambiguous or missing field, in the
 * priority customer → site → material → quantity → rate → truck → driver), or null when the
 * command is complete. answerClarification(): reads the next utterance as an answer
 * ("Yadav wala", "pehla", "doosra", "Kolar", "MP 09 wala", "30 ton").
 */
import {
  CLARIFICATION_PRIORITY,
  type Catalog,
  type Clarification,
  type ClarificationOption,
  type CommandField,
  type CommandFields,
  type ParseContext,
  type ParsedCommand,
  type Trip,
} from "../types";
import { lastMention, type EntityKind, type Extraction } from "./entities";
import { fuzzyWordMatch } from "./entities";
import { ORDINALS, STOPWORDS, WALI_WORDS } from "./lexicon";
import { aliasTokens } from "./normalize";

const FIELD_KIND: Partial<Record<CommandField, EntityKind>> = {
  customerId: "customer",
  siteId: "site",
  driverId: "driver",
  truckId: "truck",
  materialId: "material",
};

/** English and Hindi display names for an id of the given field. */
export function labelFor(field: CommandField, id: string, ctx: Pick<ParseContext, "catalog" | "activeTrips">): ClarificationOption {
  const c = ctx.catalog;
  const opt = (label: string, labelHi: string): ClarificationOption => ({ id, label, labelHi });
  switch (field) {
    case "customerId": {
      const x = c.customers.find((v) => v.id === id);
      return opt(x?.name ?? id, x?.nameHi ?? id);
    }
    case "siteId": {
      const x = c.sites.find((v) => v.id === id);
      return opt(x?.name ?? id, x?.nameHi ?? id);
    }
    case "driverId": {
      const x = c.drivers.find((v) => v.id === id);
      return opt(x?.name ?? id, x?.nameHi ?? id);
    }
    case "truckId": {
      const x = c.trucks.find((v) => v.id === id);
      return opt(x?.display ?? id, x?.display ?? id);
    }
    case "materialId": {
      const x = c.materials.find((v) => v.id === id);
      return opt(x?.name ?? id, x?.nameHi ?? id);
    }
    case "tripId": {
      const t = ctx.activeTrips.find((v) => v.id === id);
      return t ? tripLabel(t, c) : opt(id, id);
    }
    default:
      return opt(id, id);
  }
}

function tripLabel(t: Trip, c: Catalog): ClarificationOption {
  const cust = c.customers.find((v) => v.id === t.customerId);
  const site = c.sites.find((v) => v.id === t.siteId);
  const truck = c.trucks.find((v) => v.id === t.truckId);
  const suffix = truck ? ` (${truck.display})` : "";
  return {
    id: t.id,
    label: `${cust?.name ?? t.customerId} — ${site?.name ?? t.siteId}${suffix}`,
    labelHi: `${cust?.nameHi ?? t.customerId} — ${site?.nameHi ?? t.siteId}${suffix}`,
  };
}

/** All choices for a field when nothing narrower is known. */
function allIds(field: CommandField, ctx: Pick<ParseContext, "catalog" | "activeTrips">): string[] {
  const c = ctx.catalog;
  switch (field) {
    case "customerId":
      return c.customers.map((x) => x.id);
    case "driverId":
      return c.drivers.map((x) => x.id);
    case "truckId":
      return c.trucks.map((x) => x.id);
    case "materialId":
      return c.materials.map((x) => x.id);
    case "tripId":
      return ctx.activeTrips.map((t) => t.id);
    default:
      return [];
  }
}

const list = (items: string[], joiner: string) =>
  items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} ${joiner} ${items[items.length - 1]}`;

type Question = { hi: string; en: string; hinglish: string };

function question(field: CommandField, kind: Clarification["kind"], options: ClarificationOption[]): Question {
  const hiList = list(options.slice(0, 5).map((o) => o.labelHi), "या");
  const enList = list(options.slice(0, 5).map((o) => o.label), "or");
  const hlList = list(options.slice(0, 5).map((o) => o.label), "ya");
  const withList = (hi: string, en: string, hinglish: string): Question =>
    options.length
      ? { hi: `${hi} ${hiList}?`, en: `${en} ${enList}?`, hinglish: `${hinglish} ${hlList}?` }
      : { hi: `${hi}?`, en: `${en}?`, hinglish: `${hinglish}?` };
  switch (field) {
    case "driverId":
      return kind === "AMBIGUOUS"
        ? { hi: `${hiList}?`, en: `${enList}?`, hinglish: `${hlList}?` }
        : withList("कौन चलाएगा —", "Who will drive —", "Kaun chalayega —");
    case "siteId":
      return withList("कौन सी साइट —", "Which site —", "Kaun si site —");
    case "truckId":
      return withList("कौन सी गाड़ी —", "Which truck —", "Kaun si gaadi —");
    case "customerId":
      return withList("किसका ऑर्डर है —", "Which customer —", "Kiska order hai —");
    case "materialId":
      return withList("कौन सा माल —", "Which material —", "Kaun sa maal —");
    case "tripId":
      return withList("किस ऑर्डर के लिए —", "Which order —", "Kis order ke liye —");
    case "quantityTons":
      return { hi: "कितने टन?", en: "How many tons?", hinglish: "Kitne ton?" };
    case "ratePerTon":
      return { hi: "रेट कितना है, प्रति टन?", en: "What is the rate per ton?", hinglish: "Rate kitna hai, per ton?" };
    case "weightTons":
      return { hi: "नेट वज़न कितना है?", en: "What is the net weight?", hinglish: "Net wazan kitna hai?" };
    default:
      return { hi: "एक बार फिर बताइए?", en: "Could you say that again?", hinglish: "Ek baar phir bataiye?" };
  }
}

/** The next question for an incomplete or ambiguous command, or null if nothing is missing. */
export function buildClarification(parsed: ParsedCommand, ctx: Pick<ParseContext, "catalog" | "activeTrips">): Clarification | null {
  for (const field of CLARIFICATION_PRIORITY) {
    if (parsed.fields[field] !== undefined) continue;
    const candidates = parsed.candidates?.[field] ?? [];
    const isMissing = parsed.missing.includes(field);
    if (candidates.length > 1 && !isMissing) {
      const options = candidates.map((id) => labelFor(field, id, ctx));
      const kind = field === "tripId" ? "WHICH_TRIP" : "AMBIGUOUS";
      const q = question(field, kind, options);
      return { kind, field, questionHi: q.hi, questionEn: q.en, questionHinglish: q.hinglish, options };
    }
    if (isMissing) {
      const ids = candidates.length ? candidates : allIds(field, ctx);
      const options = ids.map((id) => labelFor(field, id, ctx));
      const kind = field === "tripId" ? "WHICH_TRIP" : "MISSING";
      const q = question(field, kind, options);
      return { kind, field, questionHi: q.hi, questionEn: q.en, questionHinglish: q.hinglish, options };
    }
  }
  return null;
}

/** Label words that identify an option ("Ramesh Yadav" → ramesh, yadav). */
function optionWords(o: ClarificationOption): string[] {
  return [...aliasTokens(o.label), ...aliasTokens(o.labelHi)].filter((w) => !STOPWORDS.has(w) && !/^\d+$/.test(w));
}

/**
 * Reads an utterance as the answer to `clar`. Returns the answered field(s), or null if the
 * utterance does not answer the question.
 */
export function answerClarification(
  tokens: string[],
  ext: Extraction,
  clar: Clarification,
  ctx: ParseContext,
): CommandFields | null {
  const field = clar.field;
  const options = clar.options;
  const answer = (id: string | number): CommandFields => ({ [field]: id }) as CommandFields;
  const isOption = (id: string) => options.some((o) => o.id === id);

  if (options.length) {
    // "pehla" / "doosra" / "teesra"
    for (const t of tokens) {
      const i = ORDINALS.get(t);
      if (i !== undefined && i < options.length) return answer(options[i].id);
    }
    // A name, site or truck number that matches exactly one option.
    const kind = FIELD_KIND[field];
    if (kind) {
      const m = lastMention(ext, kind);
      const ids = m?.ids.filter(isOption) ?? [];
      if (ids.length === 1) return answer(ids[0]);
    }
    // "MP 09 wala" / "20 wala": match the RTO number of the offered trucks.
    if (field === "truckId") {
      const nums = ext.toks.filter((t) => t.kind === "num").map((t) => (t.kind === "num" ? t.value : -1));
      const hits = options.filter((o) => {
        const truck = ctx.catalog.trucks.find((tr) => tr.id === o.id);
        return truck && nums.includes(Number(truck.rto.slice(2)));
      });
      if (hits.length === 1) return answer(hits[0].id);
    }
    // Which order: by the customer, site or truck mentioned.
    if (field === "tripId") {
      const cust = lastMention(ext, "customer")?.ids ?? [];
      const site = lastMention(ext, "site")?.ids ?? [];
      const truck = lastMention(ext, "truck")?.ids ?? [];
      const hits = ctx.activeTrips.filter(
        (t) =>
          isOption(t.id) &&
          (site.includes(t.siteId) || (cust.includes(t.customerId) && !site.length) || (t.truckId !== null && truck.includes(t.truckId))),
      );
      if (hits.length === 1) return answer(hits[0].id);
    }
    // Any word of an option's name: "Yadav wala" → Ramesh Yadav.
    const words = tokens.filter((t) => !WALI_WORDS.has(t) && !STOPWORDS.has(t));
    if (words.length) {
      const scored = options
        .map((o) => {
          const ow = optionWords(o);
          return { o, score: words.filter((w) => ow.some((x) => x === w || fuzzyWordMatch(w, x))).length };
        })
        .filter((s) => s.score > 0)
        .sort((a, b) => b.score - a.score);
      if (scored.length && (scored.length === 1 || scored[0].score > scored[1].score)) return answer(scored[0].o.id);
    }
  }

  // Free values.
  const lastOf = <T>(xs: T[]): T | undefined => xs[xs.length - 1];
  const single = ext.bare.length === 1 ? ext.bare[0].value : undefined;
  if (field === "quantityTons" || field === "weightTons") {
    const v = lastOf(ext.quantities)?.value ?? single;
    if (v !== undefined && v > 0) return answer(v);
  }
  if (field === "ratePerTon") {
    const v = lastOf(ext.rates)?.value ?? single;
    if (v !== undefined && v >= 0) return answer(v);
  }
  return null;
}
