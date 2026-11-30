/**
 * Core flow at library level (what the API routes call), on a fresh seeded DB per test.
 * Demo script steps 1–4 (CLAUDE.md section 18) plus the rules of sections 6, 11, 12.
 */
import { afterEach, describe, expect, it } from "vitest";
import type { Db } from "../../db";
import { AppError } from "../../errors";
import type { CommandResult, Message, StateResponse } from "../../types";
import { cancelPending, confirmPending, handleCommand } from "../commands";
import { billsForTrip, eventsForTrip, listTrips, messagesSince, requireTrip } from "../repo";
import { approveBillById, arriveById, dispatchTripById, editBillById, rejectBillById } from "../service";
import { handleSimulatorReply } from "../simulator";
import { getState } from "../state";
import { clock, count, freshDb, tripAt } from "./helpers";

let db: Db;
afterEach(() => db?.close());

const say = (text: string, now: () => string): CommandResult => handleCommand(db, { text, source: "OWNER" }, now());

function card(r: CommandResult) {
  if (r.kind !== "CONFIRMATION") throw new Error(`expected CONFIRMATION, got ${JSON.stringify(r)}`);
  return r.card;
}

/** Messages created by one step: [role, contactId, kind]. */
const recipients = (msgs: Message[]) => msgs.map((m) => [m.contactRole, m.contactId, m.kind]);

describe("demo script steps 1–4", () => {
  it("order → which Ramesh → Yadav wala → bill → accountant approves → dispatch", () => {
    db = freshDb();
    const now = clock();

    // 1. Order, confirmed by voice ("haan").
    const c1 = card(say("Sharma ji ka order, Kolar wali site, 70 mm gitti 30 ton, kal subah tak", now));
    expect(c1.messages.map((m) => [m.key, m.contactRole, m.contactId, m.contactName])).toEqual([["order.receiver", "RECEIVER_REP", "site_1", "Anil Tiwari"]]);
    expect(c1.stageAfter).toBe("ORDERED");
    const yes = say("haan", now);
    expect(yes).toEqual({ kind: "CONFIRM_PENDING", pendingId: c1.pendingId, heard: "haan" });
    const r1 = confirmPending(db, c1.pendingId, {}, now());
    const trip = r1.trips[0];
    expect(r1.stage).toBe("ORDERED");
    expect(recipients(r1.messages)).toEqual([["RECEIVER_REP", "site_1", "TEXT"]]);
    expect(r1.messages[0].text).toContain("नमस्ते अनिल तिवारी जी"); // Devanagari rep name
    expect(r1.events.map((e) => [e.type, e.fromStage, e.toStage])).toEqual([["TRIP_CREATED", null, "ORDERED"]]);

    // 2. Load: ambiguous driver → clarification → "Yadav wala" → card → confirm.
    const q = say("MP 20 3333 pe load karo, Ramesh chalayega", now);
    expect(q.kind).toBe("CLARIFICATION");
    if (q.kind !== "CLARIFICATION") return;
    expect(q.clarification.questionHi).toBe("रमेश यादव या रमेश पटेल?");
    expect(q.pending.status).toBe("AWAITING_CLARIFICATION");
    const c2 = card(say("Yadav wala", now));
    expect(c2.pendingId).toBe(q.pending.id); // same pending command, now awaiting confirmation
    expect(c2.messages.map((m) => [m.key, m.contactRole, m.contactId, m.kind])).toEqual([["loading.driver", "DRIVER", "drv_1", "VOICE_NOTE"]]);
    const r2 = confirmPending(db, c2.pendingId, {}, now());
    expect(r2.stage).toBe("LOADING");
    expect(recipients(r2.messages)).toEqual([["DRIVER", "drv_1", "VOICE_NOTE"]]);
    expect(r2.messages[0].text).toBe("रमेश भाई, MP 20 GA 3333 पर 70 mm गिट्टी 30 टन लोड करवाओ। माल शर्मा जी की कोलार रोड साइट जाएगा।");
    expect(r2.events.map((e) => e.type)).toEqual(["STAGE_CHANGED", "TRUCK_ASSIGNED"]);
    expect(requireTrip(db, trip.id)).toMatchObject({ truckId: "trk_1", driverId: "drv_1" });

    // 3. Bill line → draft (no invoice number) → accountant approves → customer main gets the bill.
    const c3 = card(say("MP 20 3333, 70 mm, 30 ton, 61 rupaye", now));
    expect(c3.fields.find((f) => f.field === "total")?.value).toBe("₹1,922");
    expect(c3.messages).toEqual([]);
    const r3 = confirmPending(db, c3.pendingId, {}, now());
    expect(r3.stage).toBe("BILL_PENDING");
    expect(r3.messages).toEqual([]);
    const draft = r3.bills[0];
    expect(draft).toMatchObject({ status: "DRAFT", invoiceNumber: null, taxableValue: 1830, cgst: 45.75, sgst: 45.75, igst: 0, roundOff: 0.5, total: 1922 });
    const approved = approveBillById(db, draft.id, { approvedBy: "ACCOUNTANT" }, now());
    expect(approved.trip.stage).toBe("BILLED");
    expect(approved.bill).toMatchObject({ status: "APPROVED", approvedBy: "ACCOUNTANT", invoiceNumber: "GKH/2026-27/0001" });
    expect(recipients(approved.messages)).toEqual([["CUSTOMER_MAIN", "cust_1", "DOCUMENT"]]);
    expect(approved.messages[0]).toMatchObject({ documentUrl: `/api/bills/${draft.id}/pdf` });
    expect(approved.messages[0].text).toBe("नमस्ते, बिल नंबर GKH/2026-27/0001 — ₹1,922। बिल संलग्न है।");

    // 4. Dispatch by voice → driver voice note + receiver rep text with ETA.
    const c4 = card(say("MP 20 3333 nikal gayi", now));
    expect(c4.stageAfter).toBe("IN_TRANSIT");
    const r4 = confirmPending(db, c4.pendingId, {}, now());
    expect(r4.stage).toBe("IN_TRANSIT");
    expect(recipients(r4.messages)).toEqual([
      ["DRIVER", "drv_1", "VOICE_NOTE"],
      ["RECEIVER_REP", "site_1", "TEXT"],
    ]);
    expect(r4.messages[0].text).toContain("अनिल तिवारी जी मिलेंगे, नंबर +91 90000 00012");
    expect(r4.messages[1].text).toContain("ड्राइवर रमेश यादव (+91 90000 00051)");
    const dispatched = requireTrip(db, trip.id);
    expect(dispatched.eta).not.toBeNull();
    expect(dispatched.lastLocation).toBe("Plant");

    // Every stage change has an event, in order.
    expect(eventsForTrip(db, trip.id).filter((e) => e.type === "STAGE_CHANGED").map((e) => `${e.fromStage}→${e.toStage}`)).toEqual([
      "ORDERED→LOADING",
      "LOADING→BILL_PENDING",
      "BILL_PENDING→BILLED",
      "BILLED→IN_TRANSIT",
    ]);
    // The customer main number received only the bill.
    const toCustomer = messagesSince(db).filter((m) => m.contactRole === "CUSTOMER_MAIN");
    expect(toCustomer.map((m) => m.kind)).toEqual(["DOCUMENT"]);
  });
});

describe("confirmation and pending commands", () => {
  it("confirming twice creates nothing extra and returns the same result", () => {
    db = freshDb();
    const now = clock();
    const c = card(say("Verma builders ka order 20 mm saade 18 ton", now));
    const first = confirmPending(db, c.pendingId, {}, now());
    const msgs = count(db, "messages");
    const events = count(db, "events");
    const second = confirmPending(db, c.pendingId, {}, now());
    expect(second).toEqual(first);
    expect(listTrips(db)).toHaveLength(1);
    expect(count(db, "messages")).toBe(msgs);
    expect(count(db, "events")).toBe(events);
  });

  it("skipMessages is respected and recorded", () => {
    db = freshDb();
    const now = clock();
    const c = card(say("Sharma ji ka order Kolar site 70 mm 30 ton", now));
    const r = confirmPending(db, c.pendingId, { skipMessages: ["order.receiver"] }, now());
    expect(r.messages).toEqual([]);
    expect(r.events.map((e) => e.type)).toEqual(["TRIP_CREATED", "MESSAGE_SKIPPED"]);
    expect(count(db, "messages")).toBe(0);
  });

  it("'receiver ko mat bhejo' unticks the receiver message on the card", () => {
    db = freshDb();
    const now = clock();
    const c = card(say("Sharma ji ka order Kolar site 70 mm 30 ton", now));
    const updated = card(say("receiver ko mat bhejo", now));
    expect(updated.pendingId).toBe(c.pendingId);
    expect(updated.messages.map((m) => m.selected)).toEqual([false]);
    const r = confirmPending(db, c.pendingId, {}, now());
    expect(r.messages).toEqual([]);
  });

  it("a new command cancels and replaces the open one; cancel works; confirm after cancel is refused", () => {
    db = freshDb();
    const now = clock();
    const first = card(say("Sharma ji ka order Kolar site 70 mm 30 ton", now));
    const second = card(say("Verma builders ka order 20 mm 10 ton", now));
    expect(second.pendingId).not.toBe(first.pendingId);
    expect(() => confirmPending(db, first.pendingId, {}, now())).toThrow(/cancelled/);
    expect(say("rehne do", now)).toMatchObject({ kind: "CANCEL_PENDING", pendingId: second.pendingId });
    expect(cancelPending(db, second.pendingId).pending.status).toBe("CANCELLED");
    expect(() => confirmPending(db, second.pendingId, {}, now())).toThrowError(AppError);
    expect(say("haan", now)).toMatchObject({ kind: "NO_ACTION", reason: "NOTHING_PENDING" });
  });

  it("noise does nothing and keeps the open question", () => {
    db = freshDb();
    const now = clock();
    expect(say("", now)).toMatchObject({ kind: "NO_ACTION", reason: "EMPTY", messageHi: "आवाज़ साफ़ नहीं आई, एक बार फिर बोलिए" });
    expect(say("asdf qwer zxcv", now)).toMatchObject({ kind: "NO_ACTION" });
    const q = say("Sharma ji ko 40 mm 25 ton chahiye", now);
    expect(q.kind).toBe("CLARIFICATION");
    const noise = say("hmm blah", now);
    expect(noise.kind).toBe("NO_ACTION");
    if (noise.kind === "NO_ACTION") expect(noise.messageHi).toContain("कौन सी साइट");
    expect(card(say("Kolar wali", now)).fields.find((f) => f.field === "siteId")?.value).toContain("Kolar Road");
  });

  it("combined order + truck goes straight to LOADING", () => {
    db = freshDb();
    const now = clock();
    const c = card(say("Patel Infra Sehore site dust 15 ton, MP 13 GA 7788, Suresh", now));
    expect(c.stageAfter).toBe("LOADING");
    expect(c.messages.map((m) => m.key)).toEqual(["order.receiver", "loading.driver"]);
    const r = confirmPending(db, c.pendingId, {}, now());
    expect(r.stage).toBe("LOADING");
    expect(recipients(r.messages)).toEqual([
      ["RECEIVER_REP", "site_5", "TEXT"],
      ["DRIVER", "drv_3", "VOICE_NOTE"],
    ]);
  });

  it("the card lists corrections", () => {
    db = freshDb();
    const now = clock();
    tripAt(db, "ORDERED", now);
    const c = card(say("MP 20 3333 pe load karo Rames Yadav chalayega", now));
    expect(c.corrections).toEqual(["आपने 'rames yadav' कहा → Ramesh Yadav"]);
    expect(c.fields.find((f) => f.field === "driverId")).toMatchObject({ heard: "rames yadav" });
  });

  it("status query is answered immediately, nothing pending", () => {
    db = freshDb();
    const now = clock();
    tripAt(db, "IN_TRANSIT", now);
    const r = say("MP 20 3333 kab pahunchegi", now);
    expect(r.kind).toBe("INFO");
    if (r.kind === "INFO") expect(r.textHi).toContain("MP 20 GA 3333 रास्ते में है");
    expect(count(db, "pending_commands", "status IN ('AWAITING_CLARIFICATION','AWAITING_CONFIRMATION')")).toBe(0);
  });
});

describe("guards in the flow", () => {
  it("unknown full truck number → 'यह गाड़ी लिस्ट में नहीं है'; partial number asks which truck", () => {
    db = freshDb();
    const now = clock();
    expect(say("MP 20 9999 nikal gayi", now)).toMatchObject({ kind: "BLOCKED", code: "NOT_FOUND", messageHi: "यह गाड़ी लिस्ट में नहीं है: MP 20 9999" });
    const q = say("3333 nikal gayi", now);
    expect(q.kind).toBe("CLARIFICATION");
    if (q.kind === "CLARIFICATION") expect(q.clarification.options.map((o) => o.label)).toEqual(["MP 20 GA 3333", "MP 09 HG 3333"]);
    // With one 3333 truck billed and ready, the partial number is resolved to it.
    tripAt(db, "BILLED", now);
    expect(card(say("3333 nikal gayi", now)).fields.find((f) => f.field === "truckId")?.value).toBe("MP 20 GA 3333");
  });

  it("dispatch before approval is blocked, with an owner alert and event", () => {
    db = freshDb();
    const now = clock();
    const trip = tripAt(db, "BILL_PENDING", now);
    expect(say("MP 20 3333 nikal gayi", now)).toMatchObject({ kind: "BLOCKED", code: "BILL_NOT_APPROVED", messageHi: "बिल अभी अप्रूव नहीं हुआ है" });
    expect(requireTrip(db, trip.id).stage).toBe("BILL_PENDING");
    expect(eventsForTrip(db, trip.id).some((e) => e.type === "DISPATCH_BLOCKED")).toBe(true);
    expect(messagesSince(db).filter((m) => m.contactRole === "OWNER").map((m) => m.text)).toEqual([
      "MP 20 GA 3333 (शर्मा जी — कोलार रोड) रवाना नहीं हुई — बिल अभी अप्रूव नहीं हुआ है।",
    ]);
    expect(() => dispatchTripById(db, trip.id, { actor: "OWNER" }, now())).toThrow("Bill not approved yet");
  });

  it("busy truck: warning names the existing trip", () => {
    db = freshDb();
    const now = clock();
    tripAt(db, "LOADING", now); // trk_1 on Sharma — Kolar Road
    card(say("Verma builders ka order 20 mm 10 ton", now));
    const r = say("haan", now);
    if (r.kind === "CONFIRM_PENDING") confirmPending(db, r.pendingId, {}, now());
    expect(say("MP 20 3333 pe load karo, Ramesh Yadav chalayega", now)).toMatchObject({
      kind: "BLOCKED",
      code: "TRUCK_BUSY",
      messageHi: "गाड़ी MP 20 GA 3333 पहले से एक चालू ट्रिप पर है: शर्मा जी — कोलार रोड",
    });
  });

  it("assign with no open order is blocked; with two orders it asks which", () => {
    db = freshDb();
    const now = clock();
    expect(say("MP 13 GA 7788 load karo", now)).toMatchObject({ kind: "BLOCKED", code: "NOT_FOUND" });
    tripAt(db, "ORDERED", now);
    tripAt(db, "ORDERED", now, { customerId: "cust_2", siteId: "site_3" });
    const q = say("MP 13 GA 7788 load karo", now);
    expect(q.kind).toBe("CLARIFICATION");
    if (q.kind !== "CLARIFICATION") return;
    expect(q.clarification).toMatchObject({ kind: "WHICH_TRIP", field: "tripId" });
    expect(q.clarification.questionHi).toContain("किस ऑर्डर के लिए");
    const c = card(say("Verma wala", now));
    const r = confirmPending(db, c.pendingId, {}, now());
    expect(r.trips[0]).toMatchObject({ customerId: "cust_2", truckId: "trk_4", driverId: "drv_3", stage: "LOADING" });
  });

  it("a bill command after approval says to edit it on the Bills screen", () => {
    db = freshDb();
    const now = clock();
    tripAt(db, "BILLED", now);
    expect(say("MP 20 3333 ka bill 30 ton 62 rupaye", now)).toMatchObject({
      kind: "BLOCKED",
      code: "BILL_ALREADY_APPROVED",
      messageEn: "Bill already approved; edit it on the Bills screen",
    });
  });

  it("approve by voice (owner)", () => {
    db = freshDb();
    const now = clock();
    const trip = tripAt(db, "BILL_PENDING", now);
    const c = card(say("MP 20 3333 ka bill pass karo", now));
    expect(c.messages.map((m) => [m.contactRole, m.contactId])).toEqual([["CUSTOMER_MAIN", "cust_1"]]);
    const r = confirmPending(db, c.pendingId, {}, now());
    expect(r.stage).toBe("BILLED");
    expect(billsForTrip(db, trip.id)[0]).toMatchObject({ status: "APPROVED", approvedBy: "OWNER" });
  });
});

describe("bills (sections 12.1, 12.2)", () => {
  it("reject → trip back to LOADING; the rejected draft never gets a number; re-bill and approve = 0001", () => {
    db = freshDb();
    const now = clock();
    const trip = tripAt(db, "BILL_PENDING", now);
    const draft = billsForTrip(db, trip.id)[0];
    const rej = rejectBillById(db, draft.id, { note: "rate galat hai", rejectedBy: "ACCOUNTANT" }, now());
    expect(rej.trip.stage).toBe("LOADING");
    expect(rej.bill).toMatchObject({ status: "REJECTED", invoiceNumber: null, notes: "rate galat hai" });
    const c = card(say("MP 20 3333 ka bill 30 ton 62 rupaye", now));
    const r = confirmPending(db, c.pendingId, {}, now());
    const ok = approveBillById(db, r.bills[0].id, { approvedBy: "ACCOUNTANT" }, now());
    expect(ok.bill.invoiceNumber).toBe("GKH/2026-27/0001");
  });

  it("two approvals in a row get consecutive numbers", () => {
    db = freshDb();
    const now = clock();
    const a = tripAt(db, "BILLED", now);
    const b = tripAt(db, "BILLED", now, { customerId: "cust_2", siteId: "site_3", truckId: "trk_3", driverId: "drv_4" });
    expect(billsForTrip(db, a.id)[0].invoiceNumber).toBe("GKH/2026-27/0001");
    expect(billsForTrip(db, b.id)[0].invoiceNumber).toBe("GKH/2026-27/0002");
  });

  it("the invoice number follows the financial year of the approval date", () => {
    db = freshDb();
    const now = clock("2027-03-31T18:29:50.000Z"); // 31 Mar 23:59:50 IST
    const a = tripAt(db, "BILLED", now);
    const later = clock("2027-03-31T18:30:00.000Z"); // 1 Apr IST
    const b = tripAt(db, "BILLED", later, { customerId: "cust_2", siteId: "site_3", truckId: "trk_3", driverId: "drv_4" });
    expect(billsForTrip(db, a.id)[0].invoiceNumber).toBe("GKH/2026-27/0001");
    expect(billsForTrip(db, b.id)[0].invoiceNumber).toBe("GKH/2027-28/0001");
  });

  it("IGST for the Nagpur site (Maharashtra)", () => {
    db = freshDb();
    const now = clock();
    const trip = tripAt(db, "BILL_PENDING", now, { customerId: "cust_3", siteId: "site_7", materialId: "mat_3", quantityTons: 20, rate: 650 });
    expect(billsForTrip(db, trip.id)[0]).toMatchObject({ taxableValue: 13000, cgst: 0, sgst: 0, igst: 650, total: 13650 });
  });

  it("edit recalculates a draft; approved bills cannot be edited", () => {
    db = freshDb();
    const now = clock();
    const trip = tripAt(db, "BILL_PENDING", now);
    const draft = billsForTrip(db, trip.id)[0];
    const edited = editBillById(db, draft.id, { ratePerTon: 62 }, now());
    expect(edited.bill).toMatchObject({ ratePerTon: 62, taxableValue: 1860, cgst: 46.5, total: 1953 });
    approveBillById(db, draft.id, { approvedBy: "OWNER" }, now());
    expect(() => editBillById(db, draft.id, { ratePerTon: 63 }, now())).toThrow(/draft/);
    expect(() => approveBillById(db, draft.id, { approvedBy: "OWNER" }, now())).toThrow(/already approved/);
  });
});

describe("simulator replies", () => {
  it("weighbridge net weight within 1% → WEIGHED, rep + driver told, no owner alert", () => {
    db = freshDb();
    const now = clock();
    const trip = tripAt(db, "IN_TRANSIT", now);
    const arrived = arriveById(db, trip.id, { actor: "SYSTEM" }, now());
    expect(recipients(arrived.messages)).toEqual([
      ["WEIGHBRIDGE", "wb_1", "TEXT"],
      ["RECEIVER_REP", "site_1", "TEXT"],
      ["DRIVER", "drv_1", "VOICE_NOTE"],
    ]);
    const r = handleSimulatorReply(db, { contactRole: "WEIGHBRIDGE", contactId: "wb_1", text: "MP 20 3333 net 30.2 ton" }, now());
    expect(r.inbound).toMatchObject({ direction: "IN", contactRole: "WEIGHBRIDGE", tripId: trip.id });
    expect(r.result.kind).toBe("INFO");
    expect(requireTrip(db, trip.id)).toMatchObject({ stage: "WEIGHED", weighbridgeWeightTons: 30.2 });
    expect(messagesSince(db).filter((m) => m.contactRole === "OWNER")).toEqual([]);
    const weightMsgs = messagesSince(db).filter((m) => m.text.includes("30.2 टन"));
    expect(weightMsgs.map((m) => m.contactRole).sort()).toEqual(["DRIVER", "RECEIVER_REP", "WEIGHBRIDGE"]);
  });

  it("weight more than 1% off the bill → owner alert with both values and the difference in kg", () => {
    db = freshDb();
    const now = clock();
    const trip = tripAt(db, "AT_WEIGHBRIDGE", now);
    handleSimulatorReply(db, { contactRole: "WEIGHBRIDGE", contactId: "wb_1", text: "गाड़ी नंबर 3333 का वज़न उनतीस टन" }, now());
    const alerts = messagesSince(db).filter((m) => m.contactRole === "OWNER");
    expect(alerts.map((m) => m.text)).toEqual(["MP 20 GA 3333: कांटे पर नेट वज़न 29 टन, बिल में 30 टन — 1000 किलो कम।"]);
    expect(eventsForTrip(db, trip.id).find((e) => e.type === "WEIGHT_MISMATCH")?.payload).toEqual({ weightTons: 29, billedTons: 30, diffKg: -1000 });
  });

  it("weight before arrival is refused politely and nothing changes", () => {
    db = freshDb();
    const now = clock();
    const trip = tripAt(db, "IN_TRANSIT", now);
    const r = handleSimulatorReply(db, { contactRole: "WEIGHBRIDGE", contactId: "wb_1", text: "MP 20 3333 net 30 ton" }, now());
    expect(r.result.kind).toBe("BLOCKED");
    expect(requireTrip(db, trip.id).stage).toBe("IN_TRANSIT");
    const last = messagesSince(db).at(-1)!;
    expect(last).toMatchObject({ contactRole: "WEIGHBRIDGE", contactId: "wb_1", direction: "OUT" });
    expect(last.text).toContain("अभी कांटे पर दर्ज नहीं है");
  });

  it("receiver 'maal mil gaya' → DELIVERED + owner alert; before weighing it is refused", () => {
    db = freshDb();
    const now = clock();
    const early = tripAt(db, "AT_WEIGHBRIDGE", now);
    expect(handleSimulatorReply(db, { contactRole: "RECEIVER_REP", contactId: "site_1", text: "maal mil gaya" }, now()).result.kind).toBe("BLOCKED");
    expect(requireTrip(db, early.id).stage).toBe("AT_WEIGHBRIDGE");
    handleSimulatorReply(db, { contactRole: "WEIGHBRIDGE", contactId: "wb_1", text: "MP 20 3333 net 30 ton" }, now());
    const r = handleSimulatorReply(db, { contactRole: "RECEIVER_REP", contactId: "site_1", text: "maal mil gaya" }, now());
    expect(r.result.kind).toBe("INFO");
    expect(requireTrip(db, early.id).stage).toBe("DELIVERED");
    expect(messagesSince(db).filter((m) => m.contactRole === "OWNER").at(-1)?.text).toBe(
      "शर्मा जी — कोलार रोड: MP 20 GA 3333 का माल पहुँच गया। अनिल तिवारी जी ने पुष्टि की।",
    );
  });

  it("the receiver rep falls back to the customer's default rep (site_2)", () => {
    db = freshDb();
    const now = clock();
    const c = card(say("Sharma ji ka order Hoshangabad road 10 mm 12 ton", now));
    expect(c.messages[0]).toMatchObject({ contactRole: "RECEIVER_REP", contactId: "site_2", contactName: "Vinod Sharma", contactPhone: "+91 90000 00011" });
    expect(c.messages[0].text).toMatch(/^नमस्ते विनोद शर्मा जी/); // customer's default rep, Devanagari
  });

  it("driver and customer replies are stored only", () => {
    db = freshDb();
    const now = clock();
    const trip = tripAt(db, "IN_TRANSIT", now);
    const r = handleSimulatorReply(db, { contactRole: "DRIVER", contactId: "drv_1", text: "Sonkatch nikal gaye" }, now());
    expect(r.inbound).toMatchObject({ direction: "IN", tripId: trip.id });
    expect(r.result.kind).toBe("INFO");
    expect(requireTrip(db, trip.id).stage).toBe("IN_TRANSIT");
    expect(() => handleSimulatorReply(db, { contactRole: "DRIVER", contactId: "drv_99", text: "hi" }, now())).toThrow(/not found/);
  });
});

describe("GET /api/state", () => {
  it("returns trips with names, contacts by role, capabilities, and only newer messages after `since`", () => {
    db = freshDb();
    const now = clock();
    tripAt(db, "LOADING", now);
    const s1: StateResponse = getState(db, undefined, now());
    expect(s1.trips[0]).toMatchObject({ customerName: "Sharma Constructions", siteName: "Kolar Road", truckDisplay: "MP 20 GA 3333", driverName: "Ramesh Yadav", repName: "Anil Tiwari" });
    expect(Object.fromEntries(Object.entries(s1.contactsByRole).map(([k, v]) => [k, v.length]))).toEqual({ DRIVER: 5, RECEIVER_REP: 7, WEIGHBRIDGE: 6, CUSTOMER_MAIN: 3 });
    expect(s1.capabilities.parser).toBe("RULES");
    expect(s1.messages).toHaveLength(2);
    expect(s1.serverTime).toBe(s1.now);
    say("Verma builders ka order 20 mm 10 ton", now);
    const s2 = getState(db, s1.serverTime, now());
    expect(s2.messages).toEqual([]);
    expect(s2.pending?.status).toBe("AWAITING_CONFIRMATION");
    expect(s2.pendingBySource).toHaveLength(1);
  });
});

describe("UI languages: owner-facing text in Hinglish, हिंदी and English", () => {
  it("cards, questions, notices, noise replies, status answers and errors carry Hinglish", () => {
    db = freshDb();
    const now = clock();

    const c1 = card(say("Sharma ji ka order, Kolar wali site, 70 mm gitti 30 ton, kal subah tak", now));
    expect(c1.titleHinglish).toMatch(/^Naya order: Sharma Constructions — Kolar Road/);
    const expected = c1.fields.find((f) => f.field === "expectedAt")!;
    expect(expected.labelHinglish).toBe("Kab tak");
    expect(expected.valueHinglish).toMatch(/^kal subah 9 baje$/);
    expect(expected.valueHi).toMatch(/^कल सुबह 9 बजे$/);
    const done = confirmPending(db, c1.pendingId, {}, now());
    expect(done.noticeHinglish).toBe("Order ban gaya");

    const q = say("MP 20 3333 pe load karo, Ramesh chalayega", now);
    if (q.kind !== "CLARIFICATION") throw new Error(q.kind);
    expect(q.clarification.questionHinglish).toBe("Ramesh Yadav ya Ramesh Patel?");
    const c2 = card(say("Yadav wala", now));
    expect(c2.titleHinglish).toMatch(/Ramesh Yadav chalayega/);
    confirmPending(db, c2.pendingId, {}, now());

    const noise = say("hmm", now);
    expect(noise).toMatchObject({ kind: "NO_ACTION" });
    if (noise.kind === "NO_ACTION") expect(noise.messageHinglish).toMatch(/^Awaaz saaf nahi aayi/);

    const status = say("MP 20 3333 kahan hai", now);
    expect(status).toMatchObject({ kind: "INFO" });
    if (status.kind === "INFO") expect(status.textHinglish).toBeTruthy();

    // Dispatch before the bill is approved: blocked, in every language.
    const blocked = say("MP 20 3333 nikal gayi", now);
    expect(blocked).toMatchObject({ kind: "BLOCKED", messageHinglish: "Bill abhi approve nahi hua hai" });

    // Owner alerts are stored with English and Hinglish copies.
    const alert = getState(db, undefined, now()).alerts[0];
    if (alert) {
      expect(alert.textEn).toBeTruthy();
      expect(alert.textHinglish).toBeTruthy();
    }
  });

  it("AppError exposes messageHinglish in the API error", () => {
    const e = new AppError("NOT_FOUND", "Truck not found", { hi: "गाड़ी नहीं मिली", hinglish: "Gaadi nahi mili" });
    expect(e.toApiError()).toEqual({ code: "NOT_FOUND", message: "Truck not found", messageHi: "गाड़ी नहीं मिली", messageHinglish: "Gaadi nahi mili" });
    expect(new AppError("NOT_FOUND", "x", "हिंदी").toApiError()).toEqual({ code: "NOT_FOUND", message: "x", messageHi: "हिंदी" });
  });
});
