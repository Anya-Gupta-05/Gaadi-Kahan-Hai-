/**
 * Section 15 — tracking, weighbridge and delivery, end to end through the voice commands, the
 * Simulator chats and the trip buttons (what the API routes call), on a fresh seeded DB per test.
 */
import { afterEach, describe, expect, it } from "vitest";
import type { Db } from "../../db";
import { AppError } from "../../errors";
import type { CommandResult } from "../../types";
import { confirmPending, handleCommand } from "../commands";
import { eventsForTrip, messagesSince, requireTrip } from "../repo";
import { approveBillById, arriveById, crossTollById, setAutoRunById } from "../service";
import { handleSimulatorReply } from "../simulator";
import { getState } from "../state";
import { runTick } from "../tick";
import { listCheckpoints } from "../tracking";
import { clock, freshDb, tripAt } from "./helpers";

let db: Db;
afterEach(() => db?.close());

const T0 = "2026-11-30T06:30:00.000Z";
const plus = (seconds: number) => new Date(Date.parse(T0) + seconds * 1000).toISOString();

function card(r: CommandResult) {
  if (r.kind !== "CONFIRMATION") throw new Error(`expected CONFIRMATION, got ${JSON.stringify(r)}`);
  return r.card;
}

/** Order → load → bill → approve → dispatch by voice and the Bills button; returns the trip id. */
function dispatchedByVoice(now: () => string): string {
  const say = (text: string) => confirmPending(db, card(handleCommand(db, { text, source: "OWNER" }, now())).pendingId, {}, now());
  const trip = say("Sharma ji ka order, Kolar wali site, 70 mm gitti 30 ton").trips[0];
  say("MP 20 3333 pe load karo, Ramesh Yadav chalayega");
  const bill = say("MP 20 3333, 70 mm, 30 ton, 61 rupaye").bills[0];
  approveBillById(db, bill.id, { approvedBy: "ACCOUNTANT" }, now());
  expect(say("MP 20 3333 nikal gayi").stage).toBe("IN_TRANSIT");
  return trip.id;
}

describe("full flow: dispatch → 2 tolls → weighbridge → weight → delivered", () => {
  it("30.2 t on a 30 t bill: no alert; tolls, three-way messages and delivery", () => {
    db = freshDb();
    const now = clock(T0);
    const id = dispatchedByVoice(now);

    // Expected times: dispatch + minutesFromDispatch at DEMO_TIME_SCALE 60 (1 demo minute = 1 s).
    const cps = listCheckpoints(db, id);
    const dispatchedAt = Date.parse(eventsForTrip(db, id).find((e) => e.toStage === "IN_TRANSIT")!.createdAt);
    expect(cps.map((c) => [c.name, (Date.parse(c.expectedAt) - dispatchedAt) / 1000])).toEqual([
      ["Dewas", 40],
      ["Sonkatch", 75],
      ["Ashta", 120],
      ["Bhopal bypass", 170],
    ]);

    // Two toll crossings → receiver updates in Devanagari, last location, ETA.
    const t1 = crossTollById(db, id, { actor: "OWNER" }, now());
    expect(t1.trip.lastLocation).toBe("Dewas");
    expect(t1.messages.map((m) => [m.contactRole, m.contactId])).toEqual([["RECEIVER_REP", "site_1"]]);
    expect(t1.messages[0].text).toContain("गाड़ी MP 20 GA 3333 देवास टोल पार कर गई है।");
    const t2 = crossTollById(db, id, { actor: "OWNER" }, now());
    expect(t2.trip.lastLocation).toBe("Sonkatch");
    expect(t2.messages[0].text).toContain("सोनकच्छ टोल पार");
    expect(Date.parse(t2.trip.eta!)).toBeGreaterThan(Date.parse(t1.messages[0].createdAt));

    // Arrive although Ashta and Bhopal bypass were not crossed (short demo).
    const a = arriveById(db, id, { actor: "OWNER" }, now());
    expect(a.trip.stage).toBe("AT_WEIGHBRIDGE");
    expect(a.messages.map((m) => [m.contactRole, m.contactId, m.kind])).toEqual([
      ["WEIGHBRIDGE", "wb_1", "TEXT"],
      ["RECEIVER_REP", "site_1", "TEXT"],
      ["DRIVER", "drv_1", "VOICE_NOTE"],
    ]);
    // Operator addressed by his Devanagari name.
    expect(a.messages[0].text).toBe("बबलू जी, MP 20 GA 3333 कांटे पर पहुँच गई है। नेट वज़न भेज दीजिए।");
    // Every message also carries English and Hinglish, for the timeline in the selected UI language.
    expect(a.messages[0]).toMatchObject({
      textEn: "Bablu, MP 20 GA 3333 has reached the weighbridge. Please send the net weight.",
      textHinglish: "Bablu ji, MP 20 GA 3333 kaante par pahunch gayi hai. Net wazan bhej dijiye.",
    });
    expect(t1.messages[0].textEn).toMatch(/^Truck MP 20 GA 3333 has crossed the Dewas toll\./);
    const sent = messagesSince(db).filter((m) => m.tripId === id && m.direction === "OUT" && m.contactRole !== "OWNER");
    expect(sent.length).toBeGreaterThan(5);
    expect(sent.every((m) => m.textEn && m.textHinglish && !/[\u0900-\u097F]/.test(m.textEn))).toBe(true);
    expect(sent.find((m) => m.contactRole === "RECEIVER_REP")?.textEn).toContain("Hello Anil Tiwari");

    // Weight from the weighbridge chat: within 1% → no owner alert.
    const w = handleSimulatorReply(db, { contactRole: "WEIGHBRIDGE", contactId: "wb_1", text: "MP 20 3333 net 30.2 ton" }, now());
    expect(w.result.kind).toBe("INFO");
    expect(requireTrip(db, id)).toMatchObject({ stage: "WEIGHED", weighbridgeWeightTons: 30.2 });
    expect(messagesSince(db).filter((m) => m.contactRole === "OWNER" && m.tripId === id)).toHaveLength(0);

    // Receiver confirms delivery.
    const d = handleSimulatorReply(db, { contactRole: "RECEIVER_REP", contactId: "site_1", text: "maal mil gaya" }, now());
    expect(d.result.kind).toBe("INFO");
    expect(requireTrip(db, id).stage).toBe("DELIVERED");
    const alerts = messagesSince(db).filter((m) => m.contactRole === "OWNER" && m.tripId === id);
    expect(alerts.map((m) => m.textEn)).toEqual([expect.stringContaining("delivered")]);
  });

  it("29.0 t on a 30 t bill: owner alert with both values and the difference in kg", () => {
    db = freshDb();
    const now = clock(T0);
    const id = dispatchedByVoice(now);
    arriveById(db, id, { actor: "OWNER" }, now());
    handleSimulatorReply(db, { contactRole: "WEIGHBRIDGE", contactId: "wb_1", text: "MP 20 3333 net 29.0 ton" }, now());
    const alert = messagesSince(db).find((m) => m.contactRole === "OWNER" && m.tripId === id)!;
    expect(alert.text).toBe("MP 20 GA 3333: कांटे पर नेट वज़न 29 टन, बिल में 30 टन — 1000 किलो कम।");
    expect(alert.textEn).toBe("MP 20 GA 3333: net weight at the weighbridge 29 t, billed 30 t — 1000 kg less.");
  });
});

describe("toll crossings", () => {
  it("refused when no toll is left, and when the truck is not on the road", () => {
    db = freshDb();
    const now = clock(T0);
    const trip = tripAt(db, "IN_TRANSIT", now);
    for (let i = 0; i < 4; i++) crossTollById(db, trip.id, { actor: "OWNER" }, now());
    expect(() => crossTollById(db, trip.id, { actor: "OWNER" }, now())).toThrow(/No toll left/);
    const billed = tripAt(db, "BILLED", now, { truckId: "trk_3", driverId: "drv_3" });
    expect(() => crossTollById(db, billed.id, { actor: "OWNER" }, now())).toThrow(AppError);
  });

  it("the Simulator state lists each trip's tolls", () => {
    db = freshDb();
    const now = clock(T0);
    const trip = tripAt(db, "IN_TRANSIT", now);
    crossTollById(db, trip.id, { actor: "OWNER" }, now());
    const view = getState(db).trips.find((t) => t.id === trip.id)!;
    expect(view.tolls.map((x) => [x.name, Boolean(x.crossedAt)])).toEqual([
      ["Dewas", true],
      ["Sonkatch", false],
      ["Ashta", false],
      ["Bhopal bypass", false],
    ]);
    expect(view).toMatchObject({ autoRun: false, weighbridgeId: "wb_1", weighbridgeName: "Kolar Dharam Kanta" });
  });
});

describe("driver location replies (never DISPATCH)", () => {
  it.each([
    ["Sonkatch nikal gaye"],
    ["सोनकच्छ पार हो गए"],
    ["Seth ji sonkach paar ho gaye, sab theek hai"],
  ])("%s → location update; Dewas and Sonkatch count as crossed", (text) => {
    db = freshDb();
    const now = clock(T0);
    const trip = tripAt(db, "IN_TRANSIT", now);
    const r = handleSimulatorReply(db, { contactRole: "DRIVER", contactId: "drv_1", text }, now());
    expect(r.result.kind).toBe("INFO");
    expect(requireTrip(db, trip.id)).toMatchObject({ stage: "IN_TRANSIT", lastLocation: "Sonkatch" });
    expect(listCheckpoints(db, trip.id).map((c) => Boolean(c.crossedAt))).toEqual([true, true, false, false]);
    const types = eventsForTrip(db, trip.id).map((e) => e.type);
    expect(types).toContain("LOCATION_UPDATED");
    expect(types.filter((t) => t === "STAGE_CHANGED")).toHaveLength(4); // nothing after dispatch
    // The driver gets a short acknowledgement in his chat.
    expect(messagesSince(db).at(-1)).toMatchObject({ contactRole: "DRIVER", contactId: "drv_1", direction: "OUT", text: "ठीक है, सोनकच्छ — नोट कर लिया। ध्यान से चलाना।" });
  });

  it("a place off the route still updates the last location; no place or no trip on the road → stored only", () => {
    db = freshDb();
    const now = clock(T0);
    const trip = tripAt(db, "IN_TRANSIT", now);
    handleSimulatorReply(db, { contactRole: "DRIVER", contactId: "drv_1", text: "Mangliya paar kiya" }, now());
    expect(requireTrip(db, trip.id).lastLocation).toBe("Mangliya");
    expect(listCheckpoints(db, trip.id).every((c) => !c.crossedAt)).toBe(true);
    handleSimulatorReply(db, { contactRole: "DRIVER", contactId: "drv_1", text: "khana kha rahe hain" }, now());
    expect(requireTrip(db, trip.id).lastLocation).toBe("Mangliya");
    // Ramesh Patel has no trip: his message is only stored.
    const r = handleSimulatorReply(db, { contactRole: "DRIVER", contactId: "drv_2", text: "Sonkatch nikal gaye" }, now());
    expect(r.result).toMatchObject({ kind: "INFO", textEn: "Message received" });
  });
});

describe("auto-run (driven by /api/tick)", () => {
  it("crosses tolls at their expected times, then arrives; repeated ticks change nothing; can be stopped", () => {
    db = freshDb();
    const trip = tripAt(db, "IN_TRANSIT", () => T0); // dispatched at T0
    setAutoRunById(db, trip.id, { actor: "OWNER", on: true }, plus(1));
    expect(getState(db, undefined, plus(1)).trips.find((t) => t.id === trip.id)!.autoRun).toBe(true);

    expect(runTick(db, plus(30)).messages).toHaveLength(0);
    const at41 = runTick(db, plus(41));
    expect(at41.messages.map((m) => m.contactRole)).toEqual(["RECEIVER_REP"]);
    expect(requireTrip(db, trip.id).lastLocation).toBe("Dewas");
    expect(runTick(db, plus(41)).messages).toHaveLength(0); // idempotent

    // Late tick: Sonkatch, Ashta, Bhopal bypass in order; route total 195 demo minutes → arrives.
    const late = runTick(db, plus(200));
    expect(late.events.filter((e) => e.type === "TOLL_CROSSED").map((e) => (e.payload as { toll: string }).toll)).toEqual(["Sonkatch", "Ashta", "Bhopal bypass"]);
    expect(requireTrip(db, trip.id).stage).toBe("AT_WEIGHBRIDGE");
    expect(runTick(db, plus(260)).messages).toHaveLength(0);
    expect(getState(db, undefined, plus(260)).trips.find((t) => t.id === trip.id)!.autoRun).toBe(false);
  });

  it("stop; and a trip dispatched long ago has its remaining tolls moved forward when auto-run starts", () => {
    db = freshDb();
    const trip = tripAt(db, "IN_TRANSIT", () => T0);
    setAutoRunById(db, trip.id, { actor: "OWNER", on: true }, plus(1));
    setAutoRunById(db, trip.id, { actor: "OWNER", on: false }, plus(2));
    // Stopped: no toll is crossed (the missed-checkpoint follow-up may ask the driver, Part 3).
    expect(runTick(db, plus(100)).events.filter((e) => e.type === "TOLL_CROSSED")).toHaveLength(0);

    // An hour later every toll is overdue: starting auto-run puts Dewas 5 demo minutes ahead.
    setAutoRunById(db, trip.id, { actor: "OWNER", on: true }, plus(3600));
    expect(runTick(db, plus(3601)).messages).toHaveLength(0);
    expect(listCheckpoints(db, trip.id).map((c) => (Date.parse(c.expectedAt) - Date.parse(plus(3600))) / 1000)).toEqual([5, 40, 85, 135]);
    expect(runTick(db, plus(3606)).events.map((e) => e.type)).toEqual(["TOLL_CROSSED"]);
  });

  it("all tolls crossed by hand: auto-run arrives after the rest of the route from the last crossing", () => {
    db = freshDb();
    const trip = tripAt(db, "IN_TRANSIT", () => T0);
    for (let i = 0; i < 4; i++) crossTollById(db, trip.id, { actor: "OWNER" }, plus(10)); // Bhopal bypass at +10 s
    setAutoRunById(db, trip.id, { actor: "OWNER", on: true }, plus(11));
    expect(runTick(db, plus(30)).messages).toHaveLength(0);
    runTick(db, plus(36)); // 195 − 170 = 25 demo minutes after the last crossing
    expect(requireTrip(db, trip.id).stage).toBe("AT_WEIGHBRIDGE");
  });
});
