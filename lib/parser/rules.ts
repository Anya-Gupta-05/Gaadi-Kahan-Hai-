/**
 * Section 8 — the rule-based parser. Always available, no key; this is what judges run.
 *
 * parseCommand(text, context) is PURE: master data, active trips and the pending command come in
 * through ParseContext; it never touches the database. Steps:
 *   normalize → tag numbers → find entities → detect intent signals →
 *   (pending command? try CONFIRM / CANCEL / partial skip / clarification answer first) →
 *   choose intent → resolve fields, candidates and missing fields (with chat context) → result.
 * Nothing is executed here: the API layer turns the result into a card or a question.
 */
import type {
  Catalog,
  CommandField,
  CommandFields,
  CommandParser,
  EntityMatch,
  Intent,
  ParseContext,
  ParsedCommand,
  Trip,
  TripStage,
} from "../types";
import { answerClarification } from "./clarify";
import { extractEntities, lastMention, mentionsOf, type Extraction, type Mention } from "./entities";
import { chooseIntent, detectSignals, detectSkipRoles, isBareNegation, type Signals, type Support } from "./intents";
import { normalize, type Normalized } from "./normalize";

// ── Helpers ──────────────────────────────────────────────────────────────────

type Resolved = { id?: string; candidates?: string[]; mention?: Mention };

const fromMention = (m: Mention | undefined): Resolved =>
  !m ? {} : m.ids.length === 1 ? { id: m.ids[0], mention: m } : { candidates: m.ids, mention: m };

const known = (r: Resolved) => r.id !== undefined || (r.candidates?.length ?? 0) > 0;

const lastOf = <T>(xs: T[]): T | undefined => xs[xs.length - 1];

const PRE_TRANSIT: TripStage[] = ["ORDERED", "LOADING", "BILL_PENDING", "BILLED"];
const ON_ROAD: TripStage[] = ["IN_TRANSIT", "AT_WEIGHBRIDGE", "WEIGHED"];
const ALL_ACTIVE: TripStage[] = [...PRE_TRANSIT, ...ON_ROAD];

/** Stages in which a trip is the natural target of each intent (used to narrow ambiguity). */
const TARGET_STAGES: Partial<Record<Intent, TripStage[]>> = {
  CREATE_BILL: ["LOADING", "BILL_PENDING"],
  APPROVE_BILL: ["BILL_PENDING"],
  DISPATCH: ["LOADING", "BILL_PENDING", "BILLED"],
  STATUS_QUERY: ALL_ACTIVE,
  REPORT_WEIGHT: ["AT_WEIGHBRIDGE", "IN_TRANSIT"],
  CONFIRM_DELIVERY: ["WEIGHED", "AT_WEIGHBRIDGE", "IN_TRANSIT"],
};

/** Active trips belonging to the chat the message came from (all trips for the owner). */
function chatTrips(ctx: ParseContext): Trip[] {
  const src = ctx.source;
  if (src === "OWNER") return ctx.activeTrips;
  const siteOf = (t: Trip) => ctx.catalog.sites.find((s) => s.id === t.siteId);
  switch (src.contactRole) {
    case "RECEIVER_REP":
      return ctx.activeTrips.filter((t) => t.siteId === src.contactId);
    case "WEIGHBRIDGE":
      return ctx.activeTrips.filter((t) => siteOf(t)?.weighbridgeId === src.contactId);
    case "DRIVER":
      return ctx.activeTrips.filter((t) => t.driverId === src.contactId);
    case "CUSTOMER_MAIN":
      return ctx.activeTrips.filter((t) => t.customerId === src.contactId);
  }
}

/** When a truck/driver mention is ambiguous, keep the one with a matching active trip. */
function narrow(r: Resolved, key: "truckId" | "driverId", stages: TripStage[], ctx: ParseContext): Resolved {
  if (!r.candidates) return r;
  const ids = [...new Set(
    chatTrips(ctx)
      .filter((t) => stages.includes(t.stage) && t[key] !== null && r.candidates!.includes(t[key]!))
      .map((t) => t[key]!),
  )];
  return ids.length === 1 ? { id: ids[0], mention: r.mention } : r;
}

function tripsWith(ctx: ParseContext, key: "truckId" | "driverId", id: string, stages: TripStage[]): Trip[] {
  return chatTrips(ctx).filter((t) => t[key] === id && stages.includes(t.stage));
}

function nameOf(catalog: Catalog, field: CommandField, id: string): string {
  switch (field) {
    case "customerId":
      return catalog.customers.find((x) => x.id === id)?.name ?? id;
    case "siteId":
      return catalog.sites.find((x) => x.id === id)?.name ?? id;
    case "driverId":
      return catalog.drivers.find((x) => x.id === id)?.name ?? id;
    case "truckId":
      return catalog.trucks.find((x) => x.id === id)?.display ?? id;
    case "materialId":
      return catalog.materials.find((x) => x.id === id)?.name ?? id;
    default:
      return id;
  }
}

const unknown = (heard: string, confidence = 0): ParsedCommand => ({ intent: "UNKNOWN", fields: {}, missing: [], confidence, heard });

// ── Fresh interpretation (no pending command involved) ───────────────────────

type Draft = {
  fields: CommandFields;
  candidates: Record<string, string[]>;
  missing: CommandField[];
  matches: EntityMatch[];
  alsoIntents: Intent[];
};

function interpret(norm: Normalized, signals: Signals, ext: Extraction, ctx: ParseContext): ParsedCommand {
  const { catalog } = ctx;
  const siteById = (id: string) => catalog.sites.find((s) => s.id === id);

  // Customer and site, resolved together.
  let customer = fromMention(lastMention(ext, "customer"));
  let site: Resolved = {};
  const siteMentions = mentionsOf(ext, "site");
  if (customer.id) {
    for (let i = siteMentions.length - 1; i >= 0; i--) {
      const ids = siteMentions[i].ids.filter((id) => siteById(id)?.customerId === customer.id);
      if (ids.length) {
        site = ids.length === 1 ? { id: ids[0], mention: siteMentions[i] } : { candidates: ids, mention: siteMentions[i] };
        break;
      }
    }
  } else {
    site = fromMention(lastOf(siteMentions));
  }
  if (site.id && !customer.id) {
    const owner = siteById(site.id)!.customerId;
    if (!customer.candidates || customer.candidates.includes(owner)) customer = { id: owner };
  }
  let siteOptions: string[] | null = null;
  if (customer.id && !known(site)) {
    const sites = catalog.sites.filter((s) => s.customerId === customer.id);
    if (sites.length === 1) site = { id: sites[0].id };
    else siteOptions = sites.map((s) => s.id);
  }

  let truck = fromMention(lastMention(ext, "truck"));
  let driver = fromMention(lastMention(ext, "driver"));
  const material = fromMention(lastMention(ext, "material"));
  let quantity = lastOf(ext.quantities);
  let rate = lastOf(ext.rates);
  const ctxTrips = ctx.source === "OWNER" ? [] : chatTrips(ctx);

  const support: Support = {
    customer: known(customer),
    site: known(site),
    material: known(material),
    quantity: quantity !== undefined,
    rate: rate !== undefined,
    truck: known(truck),
    driver: known(driver),
    contextTrip: ctxTrips.length > 0,
  };
  const choice = chooseIntent(signals, support);
  const intent = choice.intent;
  if (intent === "UNKNOWN" || intent === "CONFIRM" || intent === "CANCEL") {
    return { ...unknown(norm.heard), intent, confidence: intent === "UNKNOWN" ? 0 : 0.95 };
  }

  const d: Draft = { fields: {}, candidates: {}, missing: [], matches: [], alsoIntents: [] };
  const put = (field: CommandField, r: Resolved) => {
    if (r.id !== undefined) {
      (d.fields as Record<string, unknown>)[field] = r.id;
      if (r.mention) {
        d.matches.push({ field, heard: r.mention.heard, resolvedId: r.id, resolvedName: nameOf(catalog, field, r.id), exact: r.mention.exact });
      }
    } else if (r.candidates?.length) {
      d.candidates[field] = r.candidates;
    }
  };
  const need = (field: CommandField, r?: Resolved) => {
    if (!r || !known(r)) d.missing.push(field);
  };
  const setTripFrom = (trips: Trip[]) => {
    if (trips.length === 1) d.fields.tripId = trips[0].id;
    else if (trips.length > 1) d.candidates.tripId = trips.map((t) => t.id);
  };
  /** Bare number right after a span (e.g. "70 mm 30" → 30 tons). */
  const bareAfter = (end: number | undefined) => (end === undefined ? undefined : ext.bare.find((b) => b.start === end));
  const bareFrom = (start: number) => ext.bare.find((b) => b.start >= start);
  const truckDefaultDriver = (): Resolved => {
    const t = catalog.trucks.find((x) => x.id === truck.id);
    return t?.defaultDriverId ? { id: t.defaultDriverId } : {};
  };
  const stages = TARGET_STAGES[intent] ?? ALL_ACTIVE;

  switch (intent) {
    case "CREATE_ORDER": {
      put("customerId", customer);
      put("siteId", site);
      put("materialId", material);
      if (!quantity) {
        const b = bareAfter(material.mention?.end);
        if (b) quantity = b;
      }
      if (quantity) d.fields.quantityTons = quantity.value;
      if (ext.expectedAt) d.fields.expectedAt = ext.expectedAt;
      need("customerId", customer);
      if (siteOptions) {
        d.missing.push("siteId");
        d.candidates.siteId = siteOptions;
      } else need("siteId", site);
      need("materialId", material);
      if (!quantity) d.missing.push("quantityTons");
      if (known(truck)) {
        d.alsoIntents.push("ASSIGN_TRUCK");
        put("truckId", truck);
        if (!known(driver) && truck.id) driver = truckDefaultDriver();
        put("driverId", driver);
        need("driverId", driver);
      }
      break;
    }
    case "ASSIGN_TRUCK": {
      put("truckId", truck);
      if (!known(driver) && truck.id) driver = truckDefaultDriver();
      put("driverId", driver);
      need("truckId", truck);
      need("driverId", driver);
      // Which order: filtered by customer/site if named; one ORDERED trip → attach to it.
      const ordered = ctx.activeTrips.filter(
        (t) => t.stage === "ORDERED" && (!customer.id || t.customerId === customer.id) && (!site.id || t.siteId === site.id),
      );
      setTripFrom(ordered);
      break;
    }
    case "CREATE_BILL": {
      truck = narrow(truck, "truckId", stages, ctx);
      put("truckId", truck);
      put("materialId", material);
      if (quantity) d.fields.quantityTons = quantity.value;
      if (!rate) rate = bareFrom(quantity?.end ?? 0); // "30 ton 61" → rate 61
      if (rate) d.fields.ratePerTon = rate.value;
      if (truck.id) setTripFrom(tripsWith(ctx, "truckId", truck.id, stages));
      need("truckId", truck);
      if (!quantity) d.missing.push("quantityTons");
      if (!rate) d.missing.push("ratePerTon");
      break;
    }
    case "APPROVE_BILL":
    case "DISPATCH": {
      truck = narrow(truck, "truckId", stages, ctx);
      put("truckId", truck);
      if (truck.id) setTripFrom(tripsWith(ctx, "truckId", truck.id, stages));
      need("truckId", truck);
      break;
    }
    case "STATUS_QUERY": {
      truck = narrow(truck, "truckId", stages, ctx);
      driver = narrow(driver, "driverId", stages, ctx);
      put("truckId", truck);
      put("driverId", driver);
      if (truck.id) setTripFrom(tripsWith(ctx, "truckId", truck.id, stages));
      else if (driver.id) setTripFrom(tripsWith(ctx, "driverId", driver.id, stages));
      if (!known(truck) && !known(driver)) d.missing.push("truckId");
      break;
    }
    case "REPORT_WEIGHT": {
      truck = narrow(truck, "truckId", stages, ctx);
      put("truckId", truck);
      const weight = quantity ?? lastOf(ext.bare);
      if (weight) d.fields.weightTons = weight.value;
      if (truck.id) setTripFrom(tripsWith(ctx, "truckId", truck.id, stages));
      else if (!known(truck)) {
        const atKanta = ctxTrips.filter((t) => stages.includes(t.stage));
        setTripFrom(atKanta);
        if (atKanta.length === 1 && atKanta[0].truckId) d.fields.truckId = atKanta[0].truckId;
      }
      if (!weight) d.missing.push("weightTons");
      if (!known(truck) && !d.fields.tripId && !d.candidates.tripId) d.missing.push("truckId");
      break;
    }
    case "CONFIRM_DELIVERY": {
      if (known(truck)) {
        truck = narrow(truck, "truckId", stages, ctx);
        put("truckId", truck);
        if (truck.id) setTripFrom(tripsWith(ctx, "truckId", truck.id, stages));
      } else {
        setTripFrom(ctxTrips.filter((t) => stages.includes(t.stage)));
      }
      if (!d.fields.tripId && !d.candidates.tripId) d.missing.push("tripId");
      break;
    }
    default:
      return unknown(norm.heard);
  }

  // A full truck number that matches no truck: report it, do not ask "which truck?".
  const unknownTruck = ext.unknownTruck !== null && !known(truck) ? ext.unknownTruck : null;
  if (unknownTruck) d.missing = d.missing.filter((f) => f !== "truckId");

  // Section 9.4: nothing recognised → no action.
  const hasEntity = Object.keys(d.fields).length > 0 || Object.keys(d.candidates).length > 0 || ext.unknownTruck !== null;
  if (!hasEntity) return unknown(norm.heard);

  const fuzzy = d.matches.filter((m) => !m.exact).length;
  const incomplete = d.missing.length > 0 || Object.keys(d.candidates).some((k) => !(k in d.fields));
  let confidence = choice.signals > 0 ? 0.9 : 0.75;
  confidence -= 0.1 * fuzzy;
  if (incomplete) confidence -= 0.2;
  confidence = Math.max(0.1, Math.min(1, Math.round(confidence * 100) / 100));

  const parsed: ParsedCommand = {
    intent,
    fields: d.fields,
    missing: [...new Set(d.missing)],
    confidence,
    heard: norm.heard,
  };
  if (d.alsoIntents.length) parsed.alsoIntents = d.alsoIntents;
  if (Object.keys(d.candidates).length) parsed.candidates = d.candidates;
  if (d.matches.length) parsed.matches = d.matches;
  if (unknownTruck) parsed.unknownEntities = [{ field: "truckId", heard: unknownTruck }];
  return parsed;
}

/** A new command strong enough to replace the pending one (keyword + at least two fields). */
function isStrongCommand(p: ParsedCommand, signals: Signals): boolean {
  if (["UNKNOWN", "CONFIRM", "CANCEL", "CLARIFICATION_ANSWER"].includes(p.intent)) return false;
  const fieldCount = Object.keys(p.fields).length + Object.keys(p.candidates ?? {}).length;
  return (signals.get(p.intent) ?? 0) > 0 && fieldCount >= 2;
}

// ── Entry point ──────────────────────────────────────────────────────────────

export function parseCommandSync(text: string, ctx: ParseContext): ParsedCommand {
  const norm = normalize(text ?? "");
  if (norm.tokens.length === 0) return unknown(norm.heard);

  const signals = detectSignals(norm.tokens);
  const ext = extractEntities(norm.tokens, ctx.catalog, ctx.now);
  const fresh = interpret(norm, signals, ext, ctx);

  const pending =
    ctx.pending && (ctx.pending.status === "AWAITING_CONFIRMATION" || ctx.pending.status === "AWAITING_CLARIFICATION")
      ? ctx.pending
      : null;

  if (pending) {
    const strong = isStrongCommand(fresh, signals);
    if (!strong && (fresh.intent === "CANCEL" || isBareNegation(norm.tokens) || (signals.get("CANCEL") ?? 0) > 0)) {
      return { intent: "CANCEL", fields: {}, missing: [], confidence: 0.95, heard: norm.heard };
    }
    if (pending.status === "AWAITING_CONFIRMATION") {
      const skip = detectSkipRoles(norm.tokens);
      if (skip.length) {
        return { intent: "CLARIFICATION_ANSWER", fields: {}, missing: [], confidence: 0.9, heard: norm.heard, skipContactRoles: skip };
      }
      if (fresh.intent === "CONFIRM") return { ...fresh, confidence: 0.95 };
    }
    if (pending.status === "AWAITING_CLARIFICATION" && pending.clarification) {
      const fields = answerClarification(norm.tokens, ext, pending.clarification, ctx);
      if (fields && !(strong && fresh.intent !== pending.parsed.intent)) {
        return { intent: "CLARIFICATION_ANSWER", fields, missing: [], confidence: 0.9, heard: norm.heard };
      }
    }
    if (strong || (fresh.intent !== "UNKNOWN" && fresh.intent !== "CONFIRM" && fresh.intent !== "CANCEL")) return fresh;
    return unknown(norm.heard);
  }

  // Nothing pending: yes/no mean nothing, and one-word noise is ignored (section 9.4).
  if (fresh.intent === "CONFIRM" || fresh.intent === "CANCEL") return unknown(norm.heard);
  if (norm.tokens.length < 2) return unknown(norm.heard);
  return fresh;
}

/** CommandParser implementation (async to match the AI parser's signature). */
export const parseCommand: CommandParser = async (text, context) => parseCommandSync(text, context);
