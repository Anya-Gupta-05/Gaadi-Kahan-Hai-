/** Test helpers: a fresh seeded in-memory DB and a clock that moves forward per step. */
import { openDatabase, type Db } from "../../db";
import type { ApproverRole, Trip, TripStage } from "../../types";
import { approveBill, arriveAtWeighbridge, assignTruck, createDraftBill, createOrder, dispatchTrip, recordWeight } from "../actions";
import { makeTx } from "../tx";

export const freshDb = (): Db => openDatabase(":memory:");

/** 2026-11-30 12:00 IST, +1 second per call. */
export function clock(start = "2026-11-30T06:30:00.000Z") {
  let t = Date.parse(start);
  return () => {
    t += 1000;
    return new Date(t).toISOString();
  };
}

export type TripSpec = { customerId?: string; siteId?: string; materialId?: string; truckId?: string; driverId?: string; quantityTons?: number; rate?: number; approvedBy?: ApproverRole };

/** Builds a trip and walks it to `stage` using the real operations. */
export function tripAt(db: Db, stage: TripStage, now: () => string, spec: TripSpec = {}): Trip {
  const s = { customerId: "cust_1", siteId: "site_1", materialId: "mat_4", truckId: "trk_1", driverId: "drv_1", quantityTons: 30, rate: 61, approvedBy: "ACCOUNTANT" as ApproverRole, ...spec };
  const step = <T>(fn: (tx: ReturnType<typeof makeTx>) => T): T => {
    const tx = makeTx(db, now());
    return db.transaction(() => fn(tx))();
  };
  let trip = step((tx) => createOrder(tx, { customerId: s.customerId, siteId: s.siteId, materialId: s.materialId, quantityTons: s.quantityTons, expectedAt: null }));
  const order: TripStage[] = ["ORDERED", "LOADING", "BILL_PENDING", "BILLED", "IN_TRANSIT", "AT_WEIGHBRIDGE", "WEIGHED"];
  const target = order.indexOf(stage);
  if (target >= 1) trip = step((tx) => assignTruck(tx, trip.id, s.truckId, s.driverId));
  let billId = "";
  if (target >= 2) billId = step((tx) => createDraftBill(tx, trip.id, s.quantityTons, s.rate)).id;
  if (target >= 3) trip = step((tx) => approveBill(tx, billId, s.approvedBy).trip);
  if (target >= 4) trip = step((tx) => dispatchTrip(tx, trip.id));
  if (target >= 5) trip = step((tx) => arriveAtWeighbridge(tx, trip.id));
  if (target >= 6) trip = step((tx) => recordWeight(tx, trip.id, s.quantityTons).trip);
  return trip;
}

export const count = (db: Db, table: string, where = "1=1", ...params: unknown[]): number =>
  (db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE ${where}`).get(...params) as { n: number }).n;
