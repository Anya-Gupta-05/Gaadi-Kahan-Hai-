/**
 * POST /api/simulator/reply — a contact writes (or dictates) in a simulated WhatsApp chat.
 *
 * The reply is stored as an IN message, then parsed in that chat's context with only the
 * intents that role may use:
 *   WEIGHBRIDGE  → REPORT_WEIGHT     (AT_WEIGHBRIDGE → WEIGHED, mismatch alert > 1%)
 *   RECEIVER_REP → CONFIRM_DELIVERY  (WEIGHED → DELIVERED)
 *   DRIVER       → a toll or place name ("Sonkatch nikal gaye", "सोनकच्छ पार हो गए") is a LOCATION
 *                  update for his trip on the road — never DISPATCH; anything else is stored only
 *   CUSTOMER_MAIN → stored only
 * Facts reported by these contacts are recorded without owner confirmation, but only when the
 * trip is in the right stage; otherwise a polite reply goes back in the same chat.
 */
import type Database from "better-sqlite3";
import { recordMessage } from "../channels";
import { reply, type Rendered } from "../channels/templates";
import { getCatalog, nowIso } from "../db";
import { AppError, notFound } from "../errors";
import { parseCommandSync } from "../parser/rules";
import { DEVANAGARI_RE } from "../parser/text";
import type { ChatContext, ChatRole, CommandResult, Intent, Message, SimulatorReplyBody, SimulatorReplyResult, Trip } from "../types";
import { confirmDelivery, recordWeight } from "./actions";
import { makeLookup, type Lookup } from "./lookup";
import { listActiveTrips } from "./repo";
import { placeInText, recordLocation } from "./tracking";
import { makeTx } from "./tx";

type Db = Database.Database;

/** Intents each chat role may trigger. */
export const ROLE_INTENTS: Record<ChatRole, readonly Intent[]> = {
  WEIGHBRIDGE: ["REPORT_WEIGHT"],
  RECEIVER_REP: ["CONFIRM_DELIVERY"],
  DRIVER: [],
  CUSTOMER_MAIN: [],
};

function assertContact(look: Lookup, role: ChatRole, id: string): void {
  const exists =
    (role === "DRIVER" && look.findDriver(id)) ||
    (role === "RECEIVER_REP" && look.findSite(id)) ||
    (role === "WEIGHBRIDGE" && look.findWeighbridge(id)) ||
    (role === "CUSTOMER_MAIN" && look.findCustomer(id));
  if (!exists) throw notFound("Contact", `${role}/${id}`, { hi: "यह संपर्क नहीं मिला", hinglish: "Yeh contact nahi mila" });
}

/** Active trips that belong to this chat. */
function tripsForChat(look: Lookup, trips: Trip[], chat: ChatContext): Trip[] {
  switch (chat.contactRole) {
    case "DRIVER":
      return trips.filter((t) => t.driverId === chat.contactId);
    case "RECEIVER_REP":
      return trips.filter((t) => t.siteId === chat.contactId);
    case "WEIGHBRIDGE":
      return trips.filter((t) => look.findSite(t.siteId)?.weighbridgeId === chat.contactId);
    case "CUSTOMER_MAIN":
      return trips.filter((t) => t.customerId === chat.contactId);
  }
}

export function handleSimulatorReply(db: Db, body: SimulatorReplyBody, now: string = nowIso()): SimulatorReplyResult {
  const look = makeLookup(getCatalog(db));
  const chat: ChatContext = { contactRole: body.contactRole, contactId: body.contactId };
  assertContact(look, chat.contactRole, chat.contactId);
  const activeTrips = listActiveTrips(db);
  const chatTrips = tripsForChat(look, activeTrips, chat);

  return db.transaction((): SimulatorReplyResult => {
    const inbound = recordMessage(
      db,
      {
        tripId: chatTrips.length === 1 ? chatTrips[0].id : null,
        contactRole: chat.contactRole,
        contactId: chat.contactId,
        direction: "IN",
        text: body.text,
        textLang: DEVANAGARI_RE.test(body.text) ? "hi" : "en",
        kind: "TEXT",
      },
      now,
    );
    const respond = (msg: Rendered, tripId: string | null): Message =>
      recordMessage(db, { tripId, contactRole: chat.contactRole, contactId: chat.contactId, text: msg.text, textLang: msg.textLang, kind: msg.kind, textEn: msg.textEn ?? null, textHinglish: msg.textHinglish ?? null }, now);

    if (chat.contactRole === "DRIVER") {
      // Checked before any intent: "nikal gaye" here means he passed a place, not a dispatch.
      const trip = chatTrips.find((t) => t.stage === "IN_TRANSIT");
      const place = trip ? placeInText(look, body.text, look.site(trip.siteId).routeId) : null;
      if (trip && place) {
        recordLocation(makeTx(db, now), trip.id, place, "DRIVER");
        const msg = reply.locationNoted({ placeHi: place.nameHi, place: place.name });
        respond(msg, trip.id);
        return { inbound, result: { kind: "INFO", textHi: msg.text, textEn: `Location noted: ${place.name}`, textHinglish: `Location note kar li: ${place.name}`, tripId: trip.id, heard: body.text } };
      }
    }

    if (ROLE_INTENTS[chat.contactRole].length === 0) {
      return { inbound, result: { kind: "INFO", textHi: "संदेश मिल गया", textEn: "Message received", textHinglish: "Message mil gaya", tripId: inbound.tripId, heard: body.text } };
    }

    const parsed = parseCommandSync(body.text, { source: chat, pending: null, now, catalog: look.catalog, activeTrips });
    const heard = parsed.heard;
    const allowed = ROLE_INTENTS[chat.contactRole].includes(parsed.intent);
    const info = (msg: Rendered, tripId: string | null): CommandResult => {
      respond(msg, tripId);
      return { kind: "INFO", textHi: msg.text, textEn: msg.text, tripId, heard };
    };
    const refuse = (msg: Rendered, tripId: string | null, code: AppError["code"] = "INVALID_TRANSITION"): CommandResult => {
      respond(msg, tripId);
      return { kind: "BLOCKED", code, messageHi: msg.text, messageEn: msg.text, heard };
    };
    const notUnderstood = (msg: Rendered): CommandResult => {
      respond(msg, inbound.tripId);
      return { kind: "NO_ACTION", reason: "UNKNOWN_INTENT", messageHi: msg.text, messageEn: msg.text, heard };
    };
    const truckList = (ids: string[]) => ids.map((id) => look.truck(id).display);

    if (chat.contactRole === "WEIGHBRIDGE") {
      if (!allowed) return { inbound, result: notUnderstood(reply.weightNotUnderstood()) };
      const weight = parsed.fields.weightTons;
      if (weight === undefined) return { inbound, result: notUnderstood(reply.weightNotUnderstood()) };
      if (!parsed.fields.tripId) {
        const ids = parsed.candidates?.truckId ?? [];
        if (ids.length > 1) return { inbound, result: notUnderstood(reply.askFullTruck({ trucks: truckList(ids) })) };
        if (parsed.fields.truckId) {
          const truck = look.truck(parsed.fields.truckId).display;
          return { inbound, result: refuse(reply.weightWrongStage({ truck }), null) };
        }
        return { inbound, result: notUnderstood(reply.noTruckHere()) };
      }
      const trip = activeTrips.find((t) => t.id === parsed.fields.tripId)!;
      const truck = look.findTruck(trip.truckId)?.display ?? "गाड़ी";
      if (trip.stage !== "AT_WEIGHBRIDGE") return { inbound, result: refuse(reply.weightWrongStage({ truck }), trip.id) };
      recordWeight(makeTx(db, now), trip.id, weight, "WEIGHBRIDGE");
      return { inbound, result: info(reply.weightRecorded({ truck, weightTons: weight }), trip.id) };
    }

    // RECEIVER_REP
    if (!allowed) return { inbound, result: notUnderstood(reply.deliveryNotUnderstood()) };
    if (!parsed.fields.tripId) {
      const ids = parsed.candidates?.tripId ?? [];
      if (ids.length > 1) {
        const trucks = ids.map((id) => activeTrips.find((t) => t.id === id)?.truckId).filter((x): x is string => !!x);
        return { inbound, result: notUnderstood(reply.askFullTruck({ trucks: truckList(trucks) })) };
      }
      if (chatTrips.length) {
        const t = chatTrips[0];
        return { inbound, result: refuse(reply.deliveryWrongStage({ truck: look.findTruck(t.truckId)?.display ?? "गाड़ी" }), t.id) };
      }
      return { inbound, result: notUnderstood(reply.noTripHere()) };
    }
    const trip = activeTrips.find((t) => t.id === parsed.fields.tripId)!;
    const truck = look.findTruck(trip.truckId)?.display ?? "गाड़ी";
    if (trip.stage !== "WEIGHED") return { inbound, result: refuse(reply.deliveryWrongStage({ truck }), trip.id) };
    confirmDelivery(makeTx(db, now), trip.id, "RECEIVER_REP");
    return { inbound, result: info(reply.deliveryRecorded({ truck }), trip.id) };
  })();
}
