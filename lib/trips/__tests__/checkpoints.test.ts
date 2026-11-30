/**
 * Section 15 — missed checkpoints from POST /api/tick, on a controllable clock. DEMO_TIME_SCALE is
 * 60 in tests: 1 demo minute = 1 second. Route Kolar Road: Dewas due 40 s after dispatch.
 */
import { afterEach, describe, expect, it } from "vitest";
import type { Db } from "../../db";
import { messagesSince, requireTrip } from "../repo";
import { arriveById, crossTollById, setAutoRunById } from "../service";
import { handleSimulatorReply } from "../simulator";
import { runTick } from "../tick";
import { listCheckpoints } from "../tracking";
import { freshDb, tripAt } from "./helpers";

let db: Db;
afterEach(() => db?.close());

const T0 = "2026-11-30T06:30:00.000Z";
const at = (s: number) => new Date(Date.parse(T0) + s * 1000).toISOString();
const tick = (s: number) => runTick(db, at(s));
const toDriver = () => messagesSince(db).filter((m) => m.contactRole === "DRIVER" && m.direction === "OUT" && m.kind === "VOICE_NOTE" && m.text.includes("कहाँ पहुँची"));
const ownerAlerts = () => messagesSince(db).filter((m) => m.contactRole === "OWNER");

describe("missed checkpoints", () => {
  it("ask at +15, ask again at +10, ONE owner alert at +30 after the first ask; never repeated", () => {
    db = freshDb();
    const trip = tripAt(db, "IN_TRANSIT", () => T0);

    expect(tick(54).messages).toHaveLength(0); // Dewas due at 40 s, follow-up after 15 demo minutes
    const ask = tick(55);
    expect(ask.messages.map((m) => [m.contactRole, m.contactId, m.text])).toEqual([["DRIVER", "drv_1", "रमेश भाई, गाड़ी अभी कहाँ पहुँची? एक बार बता दो।"]]);
    expect(ask.events.map((e) => e.type)).toEqual(["CHECKPOINT_MISSED", "DRIVER_PINGED"]);
    for (let s = 55; s < 65; s++) expect(tick(s).messages).toHaveLength(0); // idempotent

    expect(tick(65).events.map((e) => e.type)).toEqual(["DRIVER_PINGED"]);
    for (let s = 65; s < 85; s++) expect(tick(s).messages).toHaveLength(0);
    expect(toDriver()).toHaveLength(2);

    const alert = tick(85);
    expect(alert.messages.map((m) => m.contactRole)).toEqual(["OWNER"]);
    expect(alert.messages[0].text).toBe("MP 20 GA 3333 (रमेश यादव) से जवाब नहीं आया। आख़िरी जगह: Plant।");
    expect(alert.messages[0].textEn).toBe("No reply from MP 20 GA 3333 (Ramesh Yadav). Last seen: Plant.");
    expect(alert.events.map((e) => e.type)).toEqual(["OWNER_ALERTED"]);

    // Calling tick often, much later: no new questions, no second alert (the trip stays quiet until he replies).
    for (const s of [86, 120, 200, 400, 1000]) expect(tick(s).messages).toHaveLength(0);
    expect(ownerAlerts()).toHaveLength(1);
    expect(toDriver()).toHaveLength(2);
    expect(requireTrip(db, trip.id).stage).toBe("IN_TRANSIT");
  });

  it("a driver location reply clears it; the next missed toll starts a new follow-up", () => {
    db = freshDb();
    tripAt(db, "IN_TRANSIT", () => T0);
    tick(55); // asked about Dewas
    handleSimulatorReply(db, { contactRole: "DRIVER", contactId: "drv_1", text: "सोनकच्छ पार हो गए" }, at(60));
    for (const s of [65, 85, 100]) expect(tick(s).messages).toHaveLength(0); // no ask-again, no alert
    expect(ownerAlerts()).toHaveLength(0);
    // Ashta is due at 120 s → asked at 135 s.
    expect(tick(134).messages).toHaveLength(0);
    expect(tick(135).messages.map((m) => m.contactRole)).toEqual(["DRIVER"]);
  });

  it("a reply after the alert clears overdue tolls: nothing more is sent for them", () => {
    db = freshDb();
    const trip = tripAt(db, "IN_TRANSIT", () => T0);
    tick(55);
    tick(65);
    tick(85);
    handleSimulatorReply(db, { contactRole: "DRIVER", contactId: "drv_1", text: "Dewas ke aage hain, traffic hai" }, at(300));
    expect(requireTrip(db, trip.id).lastLocation).toBe("Dewas");
    // Sonkatch, Ashta and Bhopal bypass were already overdue at 300 s: cleared by the reply.
    expect(listCheckpoints(db, trip.id).map((c) => [c.name, Boolean(c.crossedAt), Boolean(c.clearedAt)])).toEqual([
      ["Dewas", true, false],
      ["Sonkatch", false, true],
      ["Ashta", false, true],
      ["Bhopal bypass", false, true],
    ]);
    for (const s of [301, 400, 600]) expect(tick(s).messages).toHaveLength(0);
    expect(ownerAlerts()).toHaveLength(1);
  });

  it("crossing the toll in time means no follow-up; auto-run and trips off the road are never chased", () => {
    db = freshDb();
    const a = tripAt(db, "IN_TRANSIT", () => T0);
    crossTollById(db, a.id, { actor: "OWNER" }, at(50)); // Dewas crossed before its follow-up
    expect(tick(60).messages).toHaveLength(0);
    setAutoRunById(db, a.id, { actor: "OWNER", on: true }, at(61)); // auto-run crosses tolls on time
    const msgs = [70, 80, 90, 130, 180, 200].flatMap((s) => tick(s).messages);
    expect(msgs.every((m) => m.contactRole === "RECEIVER_REP" || m.contactRole === "WEIGHBRIDGE" || m.contactRole === "DRIVER")).toBe(true);
    expect(msgs.some((m) => m.text.includes("कहाँ पहुँची"))).toBe(false);

    const b = tripAt(db, "IN_TRANSIT", () => T0, { truckId: "trk_3", driverId: "drv_3", siteId: "site_2" });
    arriveById(db, b.id, { actor: "OWNER" }, at(10)); // at the weighbridge: not on the road any more
    expect(tick(500).messages.filter((m) => m.tripId === b.id)).toHaveLength(0);
  });
});
