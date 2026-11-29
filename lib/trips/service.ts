/**
 * Button actions (section 16): each runs in one DB transaction and returns what changed.
 * Voice commands reach the same operations through commands.ts.
 */
import type Database from "better-sqlite3";
import { nowIso } from "../db";
import { AppError } from "../errors";
import type { ApproveBillBody, BillActionResult, EditBillBody, RejectBillBody, TripActionBody, TripActionResult } from "../types";
import { approveBill, arriveAtWeighbridge, dispatchTrip, editBill, recordDispatchBlocked, rejectBill } from "./actions";
import { requireTrip } from "./repo";
import { assertCanDispatch } from "./stateMachine";
import { makeTx, type Tx } from "./tx";

type Db = Database.Database;

function run<T>(db: Db, now: string, fn: (tx: Tx) => T): { value: T; tx: Tx } {
  const tx = makeTx(db, now);
  const value = db.transaction(() => fn(tx))();
  return { value, tx };
}

export function approveBillById(db: Db, billId: string, body: ApproveBillBody, now: string = nowIso()): BillActionResult {
  const { value, tx } = run(db, now, (t) => approveBill(t, billId, body.approvedBy));
  return { bill: value.bill, trip: value.trip, messages: tx.out.messages };
}

export function editBillById(db: Db, billId: string, body: EditBillBody, now: string = nowIso()): BillActionResult {
  const { value: bill, tx } = run(db, now, (t) => editBill(t, billId, body, "ACCOUNTANT"));
  return { bill, trip: requireTrip(db, bill.tripId), messages: tx.out.messages };
}

export function rejectBillById(db: Db, billId: string, body: RejectBillBody, now: string = nowIso()): BillActionResult {
  const { value, tx } = run(db, now, (t) => rejectBill(t, billId, body.note, body.rejectedBy));
  return { bill: value.bill, trip: value.trip, messages: tx.out.messages };
}

/** Dispatch button. A refusal (bill not approved) is recorded as an event + owner alert, then thrown. */
export function dispatchTripById(db: Db, tripId: string, body: TripActionBody, now: string = nowIso()): TripActionResult {
  const trip = requireTrip(db, tripId);
  try {
    assertCanDispatch(trip);
  } catch (e) {
    if (e instanceof AppError && e.code === "BILL_NOT_APPROVED") run(db, now, (t) => recordDispatchBlocked(t, trip, body.actor));
    throw e;
  }
  const { value, tx } = run(db, now, (t) => dispatchTrip(t, tripId, body.actor));
  return { trip: value, messages: tx.out.messages, events: tx.out.events };
}

/** Arrival at the weighbridge (button arrives in Phase 6; used by tests now). */
export function arriveById(db: Db, tripId: string, body: TripActionBody, now: string = nowIso()): TripActionResult {
  const { value, tx } = run(db, now, (t) => arriveAtWeighbridge(t, tripId, body.actor));
  return { trip: value, messages: tx.out.messages, events: tx.out.events };
}
