import { afterEach, describe, expect, it } from "vitest";
import type { Db } from "../../db";
import { AppError } from "../../errors";
import { TRIP_STAGES, type TripStage } from "../../types";
import { ALLOWED_TRANSITIONS, canTransition, transition } from "../stateMachine";
import { eventsForTrip, requireTrip } from "../repo";
import { makeTx } from "../tx";
import { clock, count, freshDb, tripAt } from "./helpers";

let db: Db;
afterEach(() => db?.close());

const EXPECTED: Record<TripStage, TripStage[]> = {
  ORDERED: ["LOADING", "CANCELLED"],
  LOADING: ["BILL_PENDING", "CANCELLED"],
  BILL_PENDING: ["BILLED", "LOADING", "CANCELLED"],
  BILLED: ["IN_TRANSIT", "CANCELLED"],
  IN_TRANSIT: ["AT_WEIGHBRIDGE"],
  AT_WEIGHBRIDGE: ["WEIGHED"],
  WEIGHED: ["DELIVERED"],
  DELIVERED: [],
  CANCELLED: [],
};

describe("transition table (section 6)", () => {
  for (const from of TRIP_STAGES) {
    for (const to of TRIP_STAGES) {
      const allowed = EXPECTED[from].includes(to);
      it(`${from} → ${to} is ${allowed ? "allowed" : "blocked"}`, () => {
        expect(canTransition(from, to)).toBe(allowed);
      });
    }
  }

  it("CANCELLED only before IN_TRANSIT", () => {
    const cancellable = TRIP_STAGES.filter((s) => ALLOWED_TRANSITIONS[s].includes("CANCELLED"));
    expect(cancellable).toEqual(["ORDERED", "LOADING", "BILL_PENDING", "BILLED"]);
  });
});

describe("transition()", () => {
  it("updates the stage and writes a STAGE_CHANGED event with actor, from, to and payload", () => {
    db = freshDb();
    const now = clock();
    const trip = tripAt(db, "ORDERED", now);
    const tx = makeTx(db, now());
    db.transaction(() => transition(tx, trip.id, "CANCELLED", { actor: "OWNER", payload: { reason: "test" } }))();
    expect(requireTrip(db, trip.id).stage).toBe("CANCELLED");
    const ev = eventsForTrip(db, trip.id).at(-1)!;
    expect(ev).toMatchObject({ type: "STAGE_CHANGED", fromStage: "ORDERED", toStage: "CANCELLED", actor: "OWNER", payload: { reason: "test" } });
  });

  it("a blocked transition throws and writes nothing", () => {
    db = freshDb();
    const now = clock();
    const trip = tripAt(db, "IN_TRANSIT", now);
    const events = count(db, "events");
    expect(() => transition(makeTx(db, now()), trip.id, "CANCELLED", { actor: "OWNER" })).toThrow(AppError);
    expect(requireTrip(db, trip.id).stage).toBe("IN_TRANSIT");
    expect(count(db, "events")).toBe(events);
  });

  it("LOADING needs a truck and a driver", () => {
    db = freshDb();
    const now = clock();
    const trip = tripAt(db, "ORDERED", now);
    expect(() => transition(makeTx(db, now()), trip.id, "LOADING", { actor: "OWNER" })).toThrow(/truck and a driver/);
  });

  it("dispatch before approval: BILL_NOT_APPROVED with the Hindi message", () => {
    db = freshDb();
    const now = clock();
    for (const stage of ["ORDERED", "LOADING", "BILL_PENDING"] as const) {
      const trip = tripAt(db, stage, now, { truckId: stage === "ORDERED" ? "trk_1" : stage === "LOADING" ? "trk_2" : "trk_3" });
      try {
        transition(makeTx(db, now()), trip.id, "IN_TRANSIT", { actor: "OWNER" });
        expect.unreachable();
      } catch (e) {
        expect(e).toBeInstanceOf(AppError);
        expect((e as AppError).code).toBe("BILL_NOT_APPROVED");
        expect((e as AppError).messageHi).toBe("बिल अभी अप्रूव नहीं हुआ है");
      }
    }
  });

  it("one active trip per truck: the warning names the existing trip", () => {
    db = freshDb();
    const now = clock();
    tripAt(db, "LOADING", now); // trk_1 busy on Sharma — Kolar Road
    const second = tripAt(db, "ORDERED", now, { customerId: "cust_2", siteId: "site_3" });
    try {
      transition(makeTx(db, now()), second.id, "LOADING", { actor: "OWNER", patch: { truckId: "trk_1", driverId: "drv_2" } });
      expect.unreachable();
    } catch (e) {
      expect((e as AppError).code).toBe("TRUCK_BUSY");
      expect((e as AppError).messageHi).toContain("शर्मा जी — कोलार रोड");
      expect((e as AppError).message).toContain("Sharma Constructions — Kolar Road");
    }
  });

  it("a delivered truck is free again", () => {
    db = freshDb();
    const now = clock();
    const first = tripAt(db, "WEIGHED", now);
    db.transaction(() => transition(makeTx(db, now()), first.id, "DELIVERED", { actor: "RECEIVER_REP" }))();
    expect(() => tripAt(db, "LOADING", now)).not.toThrow();
  });
});
