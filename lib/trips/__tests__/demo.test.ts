/**
 * Demo trips (lib/trips/demo.ts): they load cleanly, fill every chat role, and the acceptance demo
 * (CLAUDE.md section 18) still runs unchanged on top of them.
 */
import { afterEach, describe, expect, it } from "vitest";
import { openDatabase, resetDatabase, type Db } from "../../db";
import type { CommandResult } from "../../types";
import { confirmPending, handleCommand } from "../commands";
import { seedDemoTrips } from "../demo";
import { listTrips, messagesSince } from "../repo";
import { approveBillById } from "../service";
import { handleSimulatorReply } from "../simulator";
import { clock, count } from "./helpers";

let db: Db;
afterEach(() => db?.close());

const SEEDED_AT = "2026-11-30T06:00:00.000Z";

function demoDb(): Db {
  const d = openDatabase(":memory:");
  seedDemoTrips(d, SEEDED_AT);
  return d;
}

function card(r: CommandResult) {
  if (r.kind !== "CONFIRMATION") throw new Error(`expected CONFIRMATION, got ${JSON.stringify(r)}`);
  return r.card;
}

describe("demo trips", () => {
  it("three trips at DELIVERED, IN_TRANSIT and AT_WEIGHBRIDGE, all in the past, with chats for every role", () => {
    db = demoDb();
    const trips = listTrips(db);
    expect(trips.map((t) => [t.truckId, t.stage]).sort()).toEqual([
      ["trk_3", "IN_TRANSIT"],
      ["trk_4", "DELIVERED"],
      ["trk_5", "AT_WEIGHBRIDGE"],
    ]);
    expect(trips.find((t) => t.truckId === "trk_3")?.lastLocation).toBe("Shipra");
    const msgs = messagesSince(db);
    expect(msgs.every((m) => m.createdAt <= SEEDED_AT)).toBe(true);
    expect(new Set(msgs.map((m) => m.contactRole))).toEqual(new Set(["DRIVER", "RECEIVER_REP", "WEIGHBRIDGE", "CUSTOMER_MAIN", "OWNER"]));
    expect(msgs.some((m) => m.direction === "IN" && m.contactRole === "DRIVER")).toBe(true);
    // Owner alerts: weight 300 kg short, then delivery confirmed.
    const alerts = msgs.filter((m) => m.contactRole === "OWNER").map((m) => m.textEn);
    expect(alerts).toHaveLength(2);
    expect(alerts[0]).toContain("300 kg");
    expect(alerts[1]).toContain("delivered");
    expect(count(db, "bills", "status = 'APPROVED'")).toBe(3);
    expect(count(db, "pending_commands")).toBe(0);
  });

  it("Reset demo with demoTrips reloads them; plain reset does not", () => {
    db = demoDb();
    resetDatabase(db, undefined, { demoTrips: true });
    expect(count(db, "trips")).toBe(3);
    resetDatabase(db);
    expect(count(db, "trips")).toBe(0);
  });

  it("the acceptance demo runs unchanged on top of them, and the demo trips can be played on", () => {
    db = demoDb();
    const now = clock();
    const say = (text: string) => handleCommand(db, { text, source: "OWNER" }, now());

    // 1. Order (no extra question: the demo trips are not at Sharma's sites).
    const c1 = card(say("Sharma ji ka order, Kolar wali site, 70 mm gitti 30 ton, kal subah tak"));
    const trip = confirmPending(db, c1.pendingId, {}, now()).trips[0];
    // 2. Load: same Ramesh question; MP 20 GA 3333 is free.
    const q = say("MP 20 3333 pe load karo, Ramesh chalayega");
    expect(q.kind === "CLARIFICATION" && q.clarification.questionHi).toBe("रमेश यादव या रमेश पटेल?");
    expect(confirmPending(db, card(say("Yadav wala")).pendingId, {}, now()).stage).toBe("LOADING");
    // 3. Bill → approve. Invoice numbers continue after the three demo bills.
    const draft = confirmPending(db, card(say("MP 20 3333, 70 mm, 30 ton, 61 rupaye")).pendingId, {}, now()).bills[0];
    expect(approveBillById(db, draft.id, { approvedBy: "ACCOUNTANT" }, now()).bill.invoiceNumber).toBe("GKH/2026-27/0004");
    // 4. Dispatch.
    expect(confirmPending(db, card(say("MP 20 3333 nikal gayi")).pendingId, {}, now()).trips[0]).toMatchObject({ id: trip.id, stage: "IN_TRANSIT" });

    // The truck at the weighbridge: operator weight → receiver confirms.
    const w = handleSimulatorReply(db, { contactRole: "WEIGHBRIDGE", contactId: "wb_4", text: "MP 04 HE 1122 net 25 ton" }, now());
    expect(w.result.kind).toBe("INFO");
    const d = handleSimulatorReply(db, { contactRole: "RECEIVER_REP", contactId: "site_4", text: "maal mil gaya" }, now());
    expect(d.result.kind).toBe("INFO");
    expect(listTrips(db).find((t) => t.truckId === "trk_5")?.stage).toBe("DELIVERED");

    // Combined example: MP 13 GA 7788 and Suresh are free again after their delivered demo trip.
    const c5 = card(say("Patel Infra Sehore site dust 15 ton, MP 13 GA 7788, Suresh"));
    expect(confirmPending(db, c5.pendingId, {}, now()).stage).toBe("LOADING");
  });
});
