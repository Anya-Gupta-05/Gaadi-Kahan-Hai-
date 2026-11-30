/**
 * Voice/typed commands from the Owner Console (CLAUDE.md sections 8.5, 8.6, 16).
 *
 * handleCommand()  POST /api/command — parse with context, then store ONE open pending command
 *                  per source: AWAITING_CLARIFICATION (question in Hindi + English) or
 *                  AWAITING_CONFIRMATION (confirmation card). Never executes side effects.
 *                  STATUS_QUERY is answered at once (only a DONE log row is written).
 * confirmPending() POST /api/command/[id]/confirm — executes in ONE transaction; idempotent.
 * cancelPending()  POST /api/command/[id]/cancel.
 *
 * The parser stays pure; this module does the DB reads/writes around it.
 */
import type Database from "better-sqlite3";
import { computeBill, formatRupees, needsEwayBill } from "../billing/calc";
import { tons, whenEn, whenHi, whenHinglish } from "../channels/templates";
import { demoMinutesToMs } from "../config";
import { getCatalog, newId, nowIso } from "../db";
import { AppError } from "../errors";
import { buildClarification } from "../parser/clarify";
import { detectSignals } from "../parser/intents";
import { normalize } from "../parser/normalize";
import { parseCommandSync } from "../parser/rules";
import type {
  CancelResult,
  CardField,
  Clarification,
  CommandBody,
  CommandFields,
  CommandResult,
  CommandSource,
  ConfirmationCard,
  ConfirmBody,
  ExecutionResult,
  LocalizedText,
  ParseContext,
  ParsedCommand,
  PendingCommand,
  Trip,
  TripStage,
} from "../types";
import { approveBill, assignTruck, createDraftBill, createOrder, dispatchTrip, recordDispatchBlocked } from "./actions";
import { helpReply, hintFor, isHelpRequest, likelyCommand, otherMaterials, otherMaterialsWarning, unknownCustomerName, unknownCustomerNote } from "./guidance";
import { makeLookup, type Lookup } from "./lookup";
import { planBill, planDispatch, planLoading, planOrder, toPlannedMessage, type Planned } from "./plan";
import {
  billsForTrip,
  completePending,
  getPendingResult,
  listActiveTrips,
  openPendingFor,
  requirePending,
  requireTrip,
  savePending,
  setPendingStatus,
  sourceKey,
} from "./repo";
import { handleSimulatorReply } from "./simulator";
import { assertCanBill, assertCanDispatch, assertTruckFree } from "./stateMachine";
import { makeTx, toResult } from "./tx";

type Db = Database.Database;

const NOISE_HI = "आवाज़ साफ़ नहीं आई, एक बार फिर बोलिए";
const NOISE_EN = "Couldn't catch that — please say it again";
const NOISE_HL = "Awaaz saaf nahi aayi, ek baar phir boliye";

export function buildParseContext(db: Db, source: CommandSource, now: string): ParseContext {
  return { source, pending: openPendingFor(db, source), now, catalog: getCatalog(db), activeTrips: listActiveTrips(db) };
}

// ── POST /api/command ────────────────────────────────────────────────────────

export function handleCommand(db: Db, body: CommandBody, now: string = nowIso()): CommandResult {
  // Chat sources are contacts replying in the simulator: same rules as /api/simulator/reply.
  if (body.source !== "OWNER") {
    return handleSimulatorReply(db, { contactRole: body.source.contactRole, contactId: body.source.contactId, text: body.text }, now).result;
  }
  const ctx = buildParseContext(db, "OWNER", now);
  const pending = ctx.pending;
  const parsed = parseCommandSync(body.text, ctx);
  const heard = parsed.heard;

  switch (parsed.intent) {
    case "UNKNOWN":
      return noAction(body.text, heard, pending);
    case "CONFIRM":
      if (pending?.status === "AWAITING_CONFIRMATION") return { kind: "CONFIRM_PENDING", pendingId: pending.id, heard };
      return noAction(body.text, heard, pending);
    case "CANCEL":
      if (pending) return { kind: "CANCEL_PENDING", pendingId: pending.id, heard };
      return noAction(body.text, heard, pending);
    case "CLARIFICATION_ANSWER": {
      if (!pending) return noAction(body.text, heard, pending);
      if (parsed.skipContactRoles?.length && pending.card) {
        const roles = parsed.skipContactRoles;
        const card: ConfirmationCard = {
          ...pending.card,
          messages: pending.card.messages.map((m) => (roles.includes(m.contactRole) ? { ...m, selected: false } : m)),
        };
        const saved = savePending(db, { ...pending, card });
        return { kind: "CONFIRMATION", pending: saved, card };
      }
      return proceed(db, ctx, mergeAnswer(pending.parsed, parsed.fields), `${pending.transcript} → ${body.text}`, pending);
    }
    case "STATUS_QUERY":
      return answerStatus(db, ctx, parsed, body.text);
    default:
      return proceed(db, ctx, parsed, body.text, null);
  }
}

function noAction(text: string, heard: string, pending: PendingCommand | null): CommandResult {
  const tokens = normalize(text ?? "").tokens;
  if (!tokens.length) return { kind: "NO_ACTION", reason: "EMPTY", messageHi: NOISE_HI, messageEn: NOISE_EN, messageHinglish: NOISE_HL, heard };
  const signals = detectSignals(tokens);
  if (!pending && (signals.get("CONFIRM") || signals.get("CANCEL"))) {
    return { kind: "NO_ACTION", reason: "NOTHING_PENDING", messageHi: "अभी कोई कमांड बाकी नहीं है", messageEn: "Nothing is waiting for confirmation", messageHinglish: "Abhi koi command baaki nahi hai", heard };
  }
  // "madad" / "help" / "what can you do": the example commands (nothing is done).
  if (isHelpRequest(text, tokens)) {
    const h = helpReply();
    return { kind: "INFO", textHi: h.hi, textEn: h.en, textHinglish: h.hinglish, tripId: null, heard };
  }
  const q = pending?.clarification;
  if (q) {
    return {
      kind: "NO_ACTION",
      reason: tokens.length < 2 ? "NOISE" : "NO_ENTITY",
      messageHi: `${NOISE_HI}। ${q.questionHi}`,
      messageEn: `${NOISE_EN}. ${q.questionEn}`,
      messageHinglish: `${NOISE_HL}. ${q.questionHinglish ?? q.questionEn}`,
      heard,
    };
  }
  // Not understood: still the noise line first (section 9.4), then one example of what it sounded like.
  const hint = hintFor(likelyCommand(text, signals));
  return {
    kind: "NO_ACTION",
    reason: tokens.length < 2 ? "NOISE" : "NO_ENTITY",
    messageHi: `${NOISE_HI}।\n${hint.hi}`,
    messageEn: `${NOISE_EN}.\n${hint.en}`,
    messageHinglish: `${NOISE_HL}.\n${hint.hinglish}`,
    heard,
  };
}

const blocked = (e: AppError, heard: string): CommandResult => ({
  kind: "BLOCKED",
  code: e.code,
  messageHi: e.messageHi ?? e.message,
  messageEn: e.message,
  messageHinglish: e.messageHinglish ?? e.message,
  heard,
});

/** Applies an answer to the pending command's fields. */
export function mergeAnswer(prev: ParsedCommand, answer: CommandFields): ParsedCommand {
  const fields = { ...prev.fields, ...answer };
  const candidates = Object.fromEntries(Object.entries(prev.candidates ?? {}).filter(([k]) => !(k in fields)));
  return { ...prev, fields, candidates, missing: prev.missing.filter((f) => !(f in fields)) };
}

/** Fills fields that follow from others (customer from site, default driver, which trip). */
export function enrich(p: ParsedCommand, ctx: ParseContext): ParsedCommand {
  const look = makeLookup(ctx.catalog);
  const fields: CommandFields = { ...p.fields };
  const candidates: Record<string, string[]> = { ...(p.candidates ?? {}) };
  const missing = [...p.missing];
  const assigns = p.intent === "ASSIGN_TRUCK" || (p.alsoIntents ?? []).includes("ASSIGN_TRUCK");

  if (fields.siteId && !fields.customerId) fields.customerId = look.site(fields.siteId).customerId;
  if (p.intent === "CREATE_ORDER" && fields.customerId && !fields.siteId && !candidates.siteId?.length) {
    const sites = ctx.catalog.sites.filter((s) => s.customerId === fields.customerId);
    if (sites.length === 1) fields.siteId = sites[0].id;
    else {
      candidates.siteId = sites.map((s) => s.id);
      if (!missing.includes("siteId")) missing.push("siteId");
    }
  }
  if (assigns && fields.truckId && !fields.driverId && !candidates.driverId?.length) {
    const def = look.findTruck(fields.truckId)?.defaultDriverId;
    if (def) fields.driverId = def;
  }
  if (!fields.tripId && !candidates.tripId?.length) {
    if (p.intent === "ASSIGN_TRUCK") {
      const ordered = ctx.activeTrips.filter(
        (t) => t.stage === "ORDERED" && (!fields.customerId || t.customerId === fields.customerId) && (!fields.siteId || t.siteId === fields.siteId),
      );
      if (ordered.length === 1) fields.tripId = ordered[0].id;
      else if (ordered.length > 1) candidates.tripId = ordered.map((t) => t.id);
    } else if (["CREATE_BILL", "APPROVE_BILL", "DISPATCH", "STATUS_QUERY"].includes(p.intent)) {
      const t =
        (fields.truckId && ctx.activeTrips.find((x) => x.truckId === fields.truckId)) ||
        (p.intent === "STATUS_QUERY" && fields.driverId && ctx.activeTrips.find((x) => x.driverId === fields.driverId)) ||
        null;
      if (t) fields.tripId = t.id;
    }
  }
  for (const k of Object.keys(fields)) delete candidates[k];
  const out: ParsedCommand = { ...p, fields, missing: missing.filter((f) => !(f in fields)) };
  if (Object.keys(candidates).length) out.candidates = candidates;
  else delete out.candidates;
  return out;
}

/** Stores the open pending command for a source (cancelling any other open one). */
function storePending(
  db: Db,
  source: CommandSource,
  values: { id: string; transcript: string; parsed: ParsedCommand; clarification: Clarification | null; card: ConfirmationCard | null; createdAt: string },
): PendingCommand {
  return db.transaction(() => {
    db.prepare(
      `UPDATE pending_commands SET status = 'CANCELLED'
       WHERE source = ? AND id != ? AND status IN ('AWAITING_CLARIFICATION','AWAITING_CONFIRMATION')`,
    ).run(sourceKey(source), values.id);
    return savePending(db, {
      id: values.id,
      transcript: values.transcript,
      source,
      parsed: values.parsed,
      missingFields: values.parsed.missing,
      clarification: values.clarification,
      status: values.card ? "AWAITING_CONFIRMATION" : "AWAITING_CLARIFICATION",
      createdAt: values.createdAt,
      card: values.card,
    });
  })();
}

function proceed(db: Db, ctx: ParseContext, parsed: ParsedCommand, transcript: string, existing: PendingCommand | null): CommandResult {
  const heard = parsed.heard;
  const unknown = parsed.unknownEntities?.[0];
  if (unknown) {
    return blocked(new AppError("NOT_FOUND", `Truck not found: ${unknown.heard}`, { hi: `यह गाड़ी लिस्ट में नहीं है: ${unknown.heard}`, hinglish: `Yeh gaadi list mein nahi hai: ${unknown.heard}` }), heard);
  }
  const p = enrich(parsed, ctx);
  const id = existing?.id ?? newId("pc");
  const createdAt = existing?.createdAt ?? ctx.now;

  const asked = buildClarification(p, ctx);
  // "Gupta Traders ka order …" with no such customer: say so before asking which customer.
  const unknownName = asked?.field === "customerId" && asked.kind === "MISSING" ? unknownCustomerName(transcript) : null;
  const note = unknownName ? unknownCustomerNote(unknownName) : null;
  const clarification = asked && note ? { ...asked, questionHi: `${note.hi} ${asked.questionHi}`, questionEn: `${note.en} ${asked.questionEn}`, questionHinglish: `${note.hinglish} ${asked.questionHinglish ?? asked.questionEn}` } : asked;
  if (clarification) {
    const pending = storePending(db, "OWNER", { id, transcript, parsed: p, clarification, card: null, createdAt });
    return { kind: "CLARIFICATION", pending, clarification };
  }
  try {
    precheck(db, p, ctx);
  } catch (e) {
    if (!(e instanceof AppError)) throw e;
    if (existing) setPendingStatus(db, existing.id, "CANCELLED");
    return blocked(e, heard);
  }
  const card = buildCard(db, p, ctx, id);
  const pending = storePending(db, "OWNER", { id, transcript, parsed: p, clarification: null, card, createdAt });
  return { kind: "CONFIRMATION", pending, card };
}

/** Business rules checked before showing a card (the same guards run again on confirm). */
function precheck(db: Db, p: ParsedCommand, ctx: ParseContext): void {
  const tx = makeTx(db, ctx.now);
  const f = p.fields;
  switch (p.intent) {
    case "CREATE_ORDER":
      if ((p.alsoIntents ?? []).includes("ASSIGN_TRUCK") && f.truckId) assertTruckFree(tx, f.truckId);
      return;
    case "ASSIGN_TRUCK": {
      if (!f.tripId) throw new AppError("NOT_FOUND", "No open order to load — create the order first", { hi: "कोई खुला ऑर्डर नहीं है — पहले ऑर्डर बोलिए", hinglish: "Koi khula order nahi hai — pehle order boliye" });
      const trip = requireTrip(db, f.tripId);
      if (trip.stage !== "ORDERED") throw new AppError("INVALID_TRANSITION", "This order already has a truck", { hi: "इस ऑर्डर पर पहले से गाड़ी लगी है", hinglish: "Is order par pehle se gaadi lagi hai" });
      if (f.truckId) assertTruckFree(tx, f.truckId, trip.id);
      return;
    }
    case "CREATE_BILL":
      if (!f.tripId) throw new AppError("NOT_FOUND", "This truck has no trip being loaded", { hi: "इस गाड़ी पर अभी कोई लोडिंग नहीं है", hinglish: "Is gaadi par abhi koi loading nahi hai" });
      assertCanBill(tx, requireTrip(db, f.tripId));
      return;
    case "APPROVE_BILL": {
      if (!f.tripId) throw new AppError("NOT_FOUND", "No bill found for this truck", { hi: "इस गाड़ी का कोई बिल नहीं मिला", hinglish: "Is gaadi ka koi bill nahi mila" });
      const bills = billsForTrip(db, f.tripId);
      if (bills.some((b) => b.status === "APPROVED")) {
        throw new AppError("BILL_ALREADY_APPROVED", "Bill already approved; edit it on the Bills screen", { hi: "बिल पहले ही अप्रूव हो चुका है", hinglish: "Bill pehle hi approve ho chuka hai" });
      }
      if (!bills.some((b) => b.status === "DRAFT")) throw new AppError("NOT_FOUND", "No draft bill for this truck", { hi: "इस गाड़ी का कोई ड्राफ्ट बिल नहीं है", hinglish: "Is gaadi ka koi draft bill nahi hai" });
      return;
    }
    case "DISPATCH": {
      if (!f.tripId) throw new AppError("NOT_FOUND", "This truck has no active trip", { hi: "इस गाड़ी की कोई चालू ट्रिप नहीं है", hinglish: "Is gaadi ki koi chalu trip nahi hai" });
      const trip = requireTrip(db, f.tripId);
      try {
        assertCanDispatch(trip);
      } catch (e) {
        if (e instanceof AppError && e.code === "BILL_NOT_APPROVED") {
          db.transaction(() => recordDispatchBlocked(makeTx(db, ctx.now), trip))();
        }
        throw e;
      }
      return;
    }
    default:
      throw new AppError("VALIDATION_ERROR", `Unsupported command: ${p.intent}`, { hi: "यह कमांड अभी नहीं चलती", hinglish: "Yeh command abhi nahi chalti" });
  }
}

// ── Confirmation card ────────────────────────────────────────────────────────

/** Field labels in every UI language (English, Devanagari, Hinglish). */
const LABELS: Record<string, [string, string, string]> = {
  tripId: ["Order", "ऑर्डर", "Order"],
  truckId: ["Truck", "गाड़ी", "Gaadi"],
  driverId: ["Driver", "ड्राइवर", "Driver"],
  customerId: ["Customer", "ग्राहक", "Party"],
  siteId: ["Site", "साइट", "Site"],
  materialId: ["Material", "माल", "Maal"],
  quantityTons: ["Quantity", "मात्रा", "Kitna maal"],
  expectedAt: ["Expected by", "कब तक", "Kab tak"],
  ratePerTon: ["Rate", "रेट", "Rate"],
  taxableValue: ["Taxable value", "कर योग्य राशि", "Taxable amount"],
  igst: ["IGST 5%", "IGST 5%", "IGST 5%"],
  cgst: ["CGST 2.5%", "CGST 2.5%", "CGST 2.5%"],
  sgst: ["SGST 2.5%", "SGST 2.5%", "SGST 2.5%"],
  roundOff: ["Round off", "राउंड ऑफ़", "Round off"],
  total: ["Total", "कुल", "Kul"],
  invoiceNumber: ["Invoice number", "बिल नंबर", "Bill number"],
  eta: ["ETA", "पहुँचने का समय", "Kab pahunchegi"],
};

const EWAY_WARNING: LocalizedText = {
  en: "E-way bill needed (value above ₹50,000) — confirm with your accountant",
  hi: "ई-वे बिल चाहिए (₹50,000 से ज़्यादा) — मुनीम जी से पक्का कर लीजिए",
  hinglish: "E-way bill chahiye (₹50,000 se zyada) — munim ji se pakka kar lijiye",
};

function buildCard(db: Db, p: ParsedCommand, ctx: ParseContext, pendingId: string): ConfirmationCard {
  const look = makeLookup(ctx.catalog);
  const f = p.fields;
  const rows: CardField[] = [];
  const warnings: LocalizedText[] = [];
  let planned: Planned[] = [];
  let stageAfter: TripStage | null = null;
  const title: LocalizedText = { en: "", hi: "", hinglish: "" };
  const heardFor = (field: string) => p.matches?.find((m) => m.field === field && !m.exact)?.heard;
  /** One card row; `alt` gives the value in Hindi and Hinglish when it reads differently. */
  const row = (field: string, value: string, alt?: { hi: string; hinglish: string }, labels?: [string, string, string]) => {
    const [label, labelHi, labelHinglish] = labels ?? LABELS[field] ?? [field, field, field];
    const h = heardFor(field);
    rows.push({
      field,
      label,
      labelHi,
      labelHinglish,
      value,
      ...(alt ? { valueHi: alt.hi, valueHinglish: alt.hinglish } : {}),
      ...(h ? { heard: h } : {}),
    });
  };
  const whenRow = (field: string, iso: string) => row(field, whenEn(iso), { hi: whenHi(iso, ctx.now), hinglish: whenHinglish(iso, ctx.now) });
  const trip = f.tripId ? (ctx.activeTrips.find((t) => t.id === f.tripId) ?? null) : null;
  const tripRow = (t: Trip) => row("tripId", `${look.tripLabel(t).en} · ${look.material(t.materialId).name} ${tons(t.quantityTons)} t`);
  const truckRow = (id: string) => row("truckId", look.truck(id).display);
  const driverRow = (id: string) => {
    const d = look.driver(id);
    row("driverId", `${d.name} (${d.phone})`);
  };

  switch (p.intent) {
    case "CREATE_ORDER": {
      const c = look.customer(f.customerId);
      const s = look.site(f.siteId);
      const m = look.material(f.materialId);
      const qty = f.quantityTons!;
      row("customerId", c.name);
      row("siteId", `${s.name} — ${s.address}`);
      row("materialId", m.name);
      row("quantityTons", `${tons(qty)} ton`);
      if (f.expectedAt) whenRow("expectedAt", f.expectedAt);
      const order = { customerId: c.id, siteId: s.id, materialId: m.id, quantityTons: qty, expectedAt: f.expectedAt ?? null };
      // "70 mm 30 ton aur 20 mm 10 ton": one order per material — name the other one, never drop it silently.
      const others = otherMaterials(p.heard, ctx.catalog, ctx.now, m.id).map((o) => ({ ...look.material(o.materialId), tons: o.tons }));
      if (others.length) warnings.push(otherMaterialsWarning(others, { name: m.name, nameHi: m.nameHi, tons: qty }));
      planned = planOrder(look, order, ctx.now);
      stageAfter = "ORDERED";
      title.hi = `नया ऑर्डर: ${c.nameHi} — ${s.nameHi}, ${m.nameHi} ${tons(qty)} टन`;
      title.en = `New order: ${c.name} — ${s.name}, ${m.name} ${tons(qty)} t`;
      title.hinglish = `Naya order: ${c.name} — ${s.name}, ${m.name} ${tons(qty)} ton`;
      if ((p.alsoIntents ?? []).includes("ASSIGN_TRUCK") && f.truckId && f.driverId) {
        truckRow(f.truckId);
        driverRow(f.driverId);
        planned = [...planned, ...planLoading(look, { ...order, truckId: f.truckId, driverId: f.driverId })];
        stageAfter = "LOADING";
        const truck = look.truck(f.truckId).display;
        title.hi += ` · ${truck} लोड पर`;
        title.en += ` · loading on ${truck}`;
        title.hinglish += ` · ${truck} pe loading`;
      }
      break;
    }
    case "ASSIGN_TRUCK": {
      const t = trip!;
      const truck = look.truck(f.truckId).display;
      const d = look.driver(f.driverId);
      tripRow(t);
      truckRow(f.truckId!);
      driverRow(f.driverId!);
      planned = planLoading(look, { ...t, truckId: f.truckId!, driverId: f.driverId! });
      stageAfter = "LOADING";
      title.hi = `लोडिंग: ${truck} — ${d.nameHi} (${look.tripLabel(t).hi})`;
      title.en = `Loading: ${truck} — ${d.name} (${look.tripLabel(t).en})`;
      title.hinglish = `Loading: ${truck} — ${d.name} chalayega (${look.tripLabel(t).en})`;
      break;
    }
    case "CREATE_BILL": {
      const t = trip!;
      const qty = f.quantityTons!;
      const rate = f.ratePerTon!;
      const site = look.site(t.siteId);
      const a = computeBill({
        quantityTons: qty,
        ratePerTon: rate,
        gstRate: look.material(t.materialId).gstRate,
        businessStateCode: ctx.catalog.business.stateCode,
        placeOfSupplyStateCode: site.stateCode,
      });
      tripRow(t);
      if (f.truckId) truckRow(f.truckId);
      row("quantityTons", `${tons(qty)} ton`);
      row("ratePerTon", `${formatRupees(rate)} / ton`);
      row("taxableValue", formatRupees(a.taxableValue));
      // Tax lines carry the material's rate: 5% for gitti, 18% for steel bars and cement.
      const g = look.material(t.materialId).gstRate;
      const tax = (name: string, pct: number): [string, string, string] => [`${name} ${pct}%`, `${name} ${pct}%`, `${name} ${pct}%`];
      if (a.interState) row("igst", formatRupees(a.igst), undefined, tax("IGST", g));
      else {
        row("cgst", formatRupees(a.cgst), undefined, tax("CGST", g / 2));
        row("sgst", formatRupees(a.sgst), undefined, tax("SGST", g / 2));
      }
      row("roundOff", `${a.roundOff >= 0 ? "+" : "−"}${formatRupees(Math.abs(a.roundOff))}`);
      row("total", formatRupees(a.total, 0));
      if (Math.abs(qty - t.quantityTons) > 1e-9) {
        warnings.push({
          en: `Bill quantity ${tons(qty)} t differs from the order (${tons(t.quantityTons)} t)`,
          hi: `बिल में ${tons(qty)} टन है, ऑर्डर ${tons(t.quantityTons)} टन का था`,
          hinglish: `Bill mein ${tons(qty)} ton hai, order ${tons(t.quantityTons)} ton ka tha`,
        });
      }
      if (needsEwayBill(a.total)) warnings.push(EWAY_WARNING);
      if (a.interState) {
        warnings.push({
          en: `Inter-state supply (site in state ${site.stateCode}) — IGST applies`,
          hi: `दूसरे राज्य में सप्लाई (साइट राज्य ${site.stateCode}) — IGST लगेगा`,
          hinglish: `Doosre state mein supply (site state ${site.stateCode}) — IGST lagega`,
        });
      }
      if (billsForTrip(db, t.id).some((b) => b.status === "DRAFT")) {
        warnings.push({
          en: "The existing draft bill for this trip will be replaced",
          hi: "इस ट्रिप का पुराना ड्राफ्ट बिल बदल दिया जाएगा",
          hinglish: "Is trip ka purana draft bill badal diya jayega",
        });
      }
      stageAfter = "BILL_PENDING";
      title.hi = `ड्राफ्ट बिल: ${look.tripLabel(t).hi} — ${formatRupees(a.total, 0)}`;
      title.en = `Draft bill: ${look.tripLabel(t).en} — ${formatRupees(a.total, 0)}`;
      title.hinglish = `Draft bill: ${look.tripLabel(t).en} — ${formatRupees(a.total, 0)}`;
      break;
    }
    case "APPROVE_BILL": {
      const t = trip!;
      const draft = billsForTrip(db, t.id).find((b) => b.status === "DRAFT")!;
      tripRow(t);
      row("quantityTons", `${tons(draft.quantityTons)} ton`);
      row("ratePerTon", `${formatRupees(draft.ratePerTon)} / ton`);
      row("total", formatRupees(draft.total, 0));
      row("invoiceNumber", "Assigned on approval", { hi: "अप्रूव होने पर मिलेगा", hinglish: "Approve hone par milega" });
      planned = planBill(look, { billId: draft.id, customerId: t.customerId, invoiceNumber: null, total: draft.total });
      if (needsEwayBill(draft.total)) warnings.push(EWAY_WARNING);
      stageAfter = "BILLED";
      title.hi = `बिल अप्रूव: ${look.tripLabel(t).hi}`;
      title.en = `Approve bill: ${look.tripLabel(t).en}`;
      title.hinglish = `Bill pass karo: ${look.tripLabel(t).en}`;
      break;
    }
    case "DISPATCH": {
      const t = trip!;
      const route = look.route(look.site(t.siteId).routeId);
      const eta = route ? new Date(Date.parse(ctx.now) + demoMinutesToMs(route.totalMinutes)).toISOString() : null;
      const truck = look.truck(t.truckId).display;
      tripRow(t);
      if (t.truckId) truckRow(t.truckId);
      if (t.driverId) driverRow(t.driverId);
      if (eta) whenRow("eta", eta);
      planned = planDispatch(look, { ...t, eta }, ctx.now);
      stageAfter = "IN_TRANSIT";
      title.hi = `रवाना: ${truck} → ${look.tripLabel(t).hi}`;
      title.en = `Dispatch: ${truck} → ${look.tripLabel(t).en}`;
      title.hinglish = `Ravana: ${truck} → ${look.tripLabel(t).en}`;
      break;
    }
    default:
      throw new AppError("VALIDATION_ERROR", `Unsupported command: ${p.intent}`, { hi: "यह कमांड अभी नहीं चलती", hinglish: "Yeh command abhi nahi chalti" });
  }

  const corrections = (p.matches ?? []).filter((m) => !m.exact).map((m) => `आपने '${m.heard}' कहा → ${m.resolvedName}`);
  return {
    pendingId,
    intent: p.intent,
    alsoIntents: p.alsoIntents ?? [],
    titleHi: title.hi,
    titleEn: title.en,
    titleHinglish: title.hinglish,
    fields: rows,
    messages: planned.map((x) => toPlannedMessage(x)),
    warnings: warnings.map((w) => w.en),
    warningsI18n: warnings,
    corrections,
    stageAfter,
    heard: p.heard,
  };
}


// ── STATUS_QUERY: answered immediately ───────────────────────────────────────

function statusText(t: Trip, look: Lookup, now: string): LocalizedText {
  const truck = look.findTruck(t.truckId)?.display ?? "गाड़ी";
  const truckRoman = look.findTruck(t.truckId)?.display ?? "Gaadi";
  const label = look.tripLabel(t);
  switch (t.stage) {
    case "ORDERED":
      return { hi: `${label.hi} का ऑर्डर लगा है, अभी गाड़ी तय नहीं हुई।`, en: `${label.en}: ordered, no truck assigned yet.`, hinglish: `${label.en} ka order laga hai, abhi gaadi tay nahi hui.` };
    case "LOADING":
      return { hi: `${truck} पर माल लोड हो रहा है (${label.hi})।`, en: `${truck} is loading for ${label.en}.`, hinglish: `${truckRoman} par maal load ho raha hai (${label.en}).` };
    case "BILL_PENDING":
      return { hi: `${truck} लोड है, बिल अप्रूव होना बाकी है।`, en: `${truck} is loaded; the bill is awaiting approval.`, hinglish: `${truckRoman} load hai, bill approve hona baaki hai.` };
    case "BILLED":
      return { hi: `${truck} का बिल बन गया है, गाड़ी निकलना बाकी है।`, en: `${truck} is billed and ready to leave.`, hinglish: `${truckRoman} ka bill ban gaya hai, gaadi nikalna baaki hai.` };
    case "IN_TRANSIT": {
      const at = t.lastLocation ?? "प्लांट";
      const atRoman = t.lastLocation ?? "plant";
      const eta = t.eta ? ` पहुँचने का समय ${whenHi(t.eta, now)}।` : "";
      return {
        hi: `${truck} रास्ते में है, अभी ${at} के पास।${eta}`,
        en: `${truck} is on the way, last seen at ${atRoman}.${t.eta ? ` ETA ${whenEn(t.eta)}.` : ""}`,
        hinglish: `${truckRoman} raste mein hai, abhi ${atRoman} ke paas.${t.eta ? ` ${whenHinglish(t.eta, now)} tak pahunchegi.` : ""}`,
      };
    }
    case "AT_WEIGHBRIDGE":
      return { hi: `${truck} कांटे पर है (${label.hi})।`, en: `${truck} is at the weighbridge near ${label.en}.`, hinglish: `${truckRoman} kaante par hai (${label.en}).` };
    case "WEIGHED":
      return { hi: `${truck} की तौल हो गई, माल उतर रहा है।`, en: `${truck} has been weighed; unloading at ${label.en}.`, hinglish: `${truckRoman} ki taul ho gayi, maal utar raha hai.` };
    default:
      return { hi: `${truck}: ${t.stage}`, en: `${truckRoman}: ${t.stage}`, hinglish: `${truckRoman}: ${t.stage}` };
  }
}

function answerStatus(db: Db, ctx: ParseContext, parsed: ParsedCommand, text: string): CommandResult {
  const look = makeLookup(ctx.catalog);
  const p = enrich(parsed, ctx);
  const trip = p.fields.tripId ? (ctx.activeTrips.find((t) => t.id === p.fields.tripId) ?? null) : null;
  let answer: LocalizedText;
  if (trip) answer = statusText(trip, look, ctx.now);
  else if (p.candidates?.truckId?.length) {
    const list = p.candidates.truckId.map((id) => look.truck(id).display);
    answer = { hi: `कौन सी गाड़ी? ${list.join(" या ")}`, en: `Which truck? ${list.join(" or ")}`, hinglish: `Kaun si gaadi? ${list.join(" ya ")}` };
  } else if (p.fields.truckId) {
    const t = look.truck(p.fields.truckId).display;
    answer = { hi: `${t} अभी किसी ट्रिप पर नहीं है।`, en: `${t} is not on any trip right now.`, hinglish: `${t} abhi kisi trip par nahi hai.` };
  } else if (p.fields.driverId) {
    const d = look.driver(p.fields.driverId);
    answer = { hi: `${d.nameHi} अभी किसी ट्रिप पर नहीं हैं।`, en: `${d.name} is not on any trip right now.`, hinglish: `${d.name} abhi kisi trip par nahi hain.` };
  } else if (p.candidates?.driverId?.length) {
    const list = p.candidates.driverId.map((id) => look.driver(id));
    answer = {
      hi: `${list.map((d) => d.nameHi).join(" या ")}?`,
      en: `${list.map((d) => d.name).join(" or ")}?`,
      hinglish: `${list.map((d) => d.name).join(" ya ")}?`,
    };
  } else answer = { hi: "कौन सी गाड़ी?", en: "Which truck?", hinglish: "Kaun si gaadi?" };

  // Query log only: a DONE row, no card, no side effects.
  savePending(db, { id: newId("pc"), transcript: text, source: "OWNER", parsed: p, missingFields: [], clarification: null, status: "DONE", createdAt: ctx.now, card: null });
  return { kind: "INFO", textHi: answer.hi, textEn: answer.en, textHinglish: answer.hinglish, tripId: trip?.id ?? null, heard: p.heard };
}

// ── POST /api/command/[id]/confirm and /cancel ───────────────────────────────

/** Executes a confirmed card in ONE transaction. Confirming again returns the same result. */
export function confirmPending(db: Db, id: string, body: ConfirmBody = {}, now: string = nowIso()): ExecutionResult {
  const run = db.transaction((): ExecutionResult => {
    const p = requirePending(db, id);
    if (p.status === "DONE") {
      const previous = getPendingResult(db, id);
      if (previous) return previous;
    }
    if (p.status !== "AWAITING_CONFIRMATION" || !p.card) {
      throw new AppError(
        "PENDING_NOT_ACTIVE",
        p.status === "CANCELLED" ? "This command was cancelled" : "This command is not waiting for confirmation",
        p.status === "CANCELLED" ? { hi: "यह कमांड रद्द हो चुकी है", hinglish: "Yeh command radd ho chuki hai" } : { hi: "यह कमांड पुष्टि के लिए नहीं है", hinglish: "Yeh command confirm ke liye nahi hai" },
        { status: p.status },
      );
    }
    const skip = new Set([...(body.skipMessages ?? []), ...p.card.messages.filter((m) => !m.selected).map((m) => m.key)]);
    const result = execute(db, p.parsed, skip, now);
    completePending(db, id, result);
    return result;
  });
  return run.immediate();
}

function execute(db: Db, p: ParsedCommand, skip: ReadonlySet<string>, now: string): ExecutionResult {
  const tx = makeTx(db, now);
  const f = p.fields;
  const need = <T>(v: T | undefined, name: string): T => {
    if (v === undefined || v === null) throw new AppError("VALIDATION_ERROR", `Missing ${name}`, { hi: "जानकारी अधूरी है", hinglish: "Jaankari adhoori hai" }, { field: name });
    return v;
  };
  switch (p.intent) {
    case "CREATE_ORDER": {
      const trip = createOrder(
        tx,
        { customerId: need(f.customerId, "customerId"), siteId: need(f.siteId, "siteId"), materialId: need(f.materialId, "materialId"), quantityTons: need(f.quantityTons, "quantityTons"), expectedAt: f.expectedAt ?? null },
        "OWNER",
        skip,
      );
      if ((p.alsoIntents ?? []).includes("ASSIGN_TRUCK")) {
        assignTruck(tx, trip.id, need(f.truckId, "truckId"), need(f.driverId, "driverId"), "OWNER", skip);
        return toResult(tx, "ऑर्डर बन गया और गाड़ी लोडिंग पर है", "Order created and truck sent for loading", "Order ban gaya, gaadi loading par hai");
      }
      return toResult(tx, "ऑर्डर बन गया", "Order created", "Order ban gaya");
    }
    case "ASSIGN_TRUCK":
      assignTruck(tx, need(f.tripId, "tripId"), need(f.truckId, "truckId"), need(f.driverId, "driverId"), "OWNER", skip);
      return toResult(tx, "गाड़ी लोडिंग पर है", "Truck sent for loading", "Gaadi loading par hai");
    case "CREATE_BILL":
      createDraftBill(tx, need(f.tripId, "tripId"), need(f.quantityTons, "quantityTons"), need(f.ratePerTon, "ratePerTon"), "OWNER");
      return toResult(tx, "ड्राफ्ट बिल बन गया — अप्रूव होना बाकी है", "Draft bill created — awaiting approval", "Draft bill ban gaya — approve hona baaki hai");
    case "APPROVE_BILL": {
      const draft = billsForTrip(db, need(f.tripId, "tripId")).find((b) => b.status === "DRAFT");
      if (!draft) throw new AppError("NOT_FOUND", "No draft bill for this truck", { hi: "इस गाड़ी का कोई ड्राफ्ट बिल नहीं है", hinglish: "Is gaadi ka koi draft bill nahi hai" });
      approveBill(tx, draft.id, "OWNER", skip);
      return toResult(tx, "बिल अप्रूव हो गया", "Bill approved", "Bill approve ho gaya");
    }
    case "DISPATCH":
      dispatchTrip(tx, need(f.tripId, "tripId"), "OWNER", skip);
      return toResult(tx, "गाड़ी रवाना हो गई", "Truck dispatched", "Gaadi ravana ho gayi");
    default:
      throw new AppError("VALIDATION_ERROR", `Unsupported command: ${p.intent}`, { hi: "यह कमांड अभी नहीं चलती", hinglish: "Yeh command abhi nahi chalti" });
  }
}

export function cancelPending(db: Db, id: string): CancelResult {
  return db.transaction((): CancelResult => {
    const p = requirePending(db, id);
    if (p.status === "DONE") throw new AppError("PENDING_NOT_ACTIVE", "Already confirmed; it cannot be cancelled", { hi: "यह पहले ही हो चुका है", hinglish: "Yeh pehle hi ho chuka hai" }, { status: p.status });
    if (p.status !== "CANCELLED") setPendingStatus(db, id, "CANCELLED");
    return { pending: { ...p, status: "CANCELLED" } };
  })();
}
