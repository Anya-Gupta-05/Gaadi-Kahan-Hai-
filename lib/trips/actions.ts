/**
 * The operations that change trips and bills. Each takes a Tx and must run inside a DB
 * transaction (callers in commands.ts / service.ts / simulator.ts open it), so a stage change,
 * its events and its messages are saved together or not at all.
 */
import { computeBill, financialYear, formatInvoiceNumber } from "../billing/calc";
import * as T from "../channels/templates";
import { demoMinutesToMs } from "../config";
import { newId } from "../db";
import { AppError } from "../errors";
import type { Actor, ApproverRole, Bill, Trip } from "../types";
import { planBill, planDispatch, planLoading, planOrder, type Planned } from "./plan";
import { billsForTrip, insertBill, insertTrip, nextInvoiceSerial, requireBill, requireTrip, updateBill } from "./repo";
import { assertCanBill, assertCanDispatch, transition } from "./stateMachine";
// tracking.ts imports arriveAtWeighbridge back; both sides only call each other inside functions.
import { planCheckpoints } from "./tracking";
import { txBill, txEvent, txSend, txTrip, type Tx } from "./tx";

type Skip = ReadonlySet<string>;
const NO_SKIP: Skip = new Set();

function sendAll(tx: Tx, tripId: string, planned: Planned[], skip: Skip, actor: Actor) {
  for (const p of planned) txSend(tx, { tripId, to: p.to, msg: p.msg, key: p.key, skip, actor });
}

// ── Orders and loading ───────────────────────────────────────────────────────

export type NewOrder = { customerId: string; siteId: string; materialId: string; quantityTons: number; expectedAt: string | null };

/** Creates a trip in ORDERED and confirms the order to the receiver rep. */
export function createOrder(tx: Tx, order: NewOrder, actor: Actor = "OWNER", skip: Skip = NO_SKIP): Trip {
  const site = tx.look.site(order.siteId);
  if (site.customerId !== order.customerId) {
    throw new AppError("VALIDATION_ERROR", "Site does not belong to this customer", { hi: "यह साइट इस ग्राहक की नहीं है", hinglish: "Yeh site is party ki nahi hai" });
  }
  tx.look.material(order.materialId);
  const trip: Trip = {
    id: newId("trip"),
    ...order,
    truckId: null,
    driverId: null,
    stage: "ORDERED",
    lastLocation: null,
    eta: null,
    weighbridgeWeightTons: null,
    createdAt: tx.now,
    updatedAt: tx.now,
  };
  insertTrip(tx.db, trip);
  txTrip(tx, trip);
  txEvent(tx, { tripId: trip.id, type: "TRIP_CREATED", fromStage: null, toStage: "ORDERED", actor, payload: { ...order } });
  sendAll(tx, trip.id, planOrder(tx.look, order, tx.now), skip, actor);
  return trip;
}

/** ORDERED → LOADING with a truck and driver; voice note to the driver. */
export function assignTruck(tx: Tx, tripId: string, truckId: string, driverId: string, actor: Actor = "OWNER", skip: Skip = NO_SKIP): Trip {
  tx.look.truck(truckId);
  tx.look.driver(driverId);
  const trip = transition(tx, tripId, "LOADING", { actor, patch: { truckId, driverId }, payload: { truckId, driverId } });
  txEvent(tx, { tripId, type: "TRUCK_ASSIGNED", actor, payload: { truckId, driverId } });
  sendAll(tx, tripId, planLoading(tx.look, { ...trip, truckId, driverId }), skip, actor);
  return trip;
}

// ── Bills (section 12.1 / 12.2) ──────────────────────────────────────────────

/** Amounts for a trip; place of supply = the delivery site's state. */
export function billAmounts(tx: Tx, trip: Trip, quantityTons: number, ratePerTon: number) {
  const site = tx.look.site(trip.siteId);
  const material = tx.look.material(trip.materialId);
  return computeBill({
    quantityTons,
    ratePerTon,
    gstRate: material.gstRate,
    businessStateCode: tx.look.catalog.business.stateCode,
    placeOfSupplyStateCode: site.stateCode,
  });
}

/**
 * LOADING → BILL_PENDING with a DRAFT bill (no invoice number yet). If the trip already has a
 * draft, it is updated instead of creating a second one.
 */
export function createDraftBill(tx: Tx, tripId: string, quantityTons: number, ratePerTon: number, actor: Actor = "OWNER"): Bill {
  const trip = requireTrip(tx.db, tripId);
  assertCanBill(tx, trip);
  const { interState: _inter, ...amounts } = billAmounts(tx, trip, quantityTons, ratePerTon);
  void _inter;
  const draft = billsForTrip(tx.db, tripId).find((b) => b.status === "DRAFT");
  if (draft) {
    const bill = updateBill(tx.db, draft.id, { quantityTons, ratePerTon, ...amounts });
    txEvent(tx, { tripId, type: "BILL_EDITED", actor, payload: { billId: bill.id, quantityTons, ratePerTon, total: bill.total } });
    txTrip(tx, trip);
    return txBill(tx, bill);
  }
  const bill: Bill = {
    id: newId("bill"),
    tripId,
    invoiceNumber: null,
    quantityTons,
    ratePerTon,
    ...amounts,
    status: "DRAFT",
    approvedBy: null,
    approvedAt: null,
    notes: null,
    createdAt: tx.now,
  };
  insertBill(tx.db, bill);
  txBill(tx, bill);
  txEvent(tx, { tripId, type: "BILL_CREATED", actor, payload: { billId: bill.id, quantityTons, ratePerTon, total: bill.total } });
  transition(tx, tripId, "BILL_PENDING", { actor, payload: { billId: bill.id } });
  return bill;
}

/**
 * Approves a DRAFT: takes the next invoice number for the financial year (inside this
 * transaction, so numbers are sequential with no gaps), BILL_PENDING → BILLED, and sends the
 * bill to the customer main number only.
 */
export function approveBill(tx: Tx, billId: string, approvedBy: ApproverRole, skip: Skip = NO_SKIP): { bill: Bill; trip: Trip } {
  const current = requireBill(tx.db, billId);
  if (current.status === "APPROVED") {
    throw new AppError("BILL_ALREADY_APPROVED", "Bill already approved; edit it on the Bills screen", { hi: "बिल पहले ही अप्रूव हो चुका है", hinglish: "Bill pehle hi approve ho chuka hai" }, { billId });
  }
  if (current.status !== "DRAFT") throw new AppError("INVALID_TRANSITION", "Only a draft bill can be approved", { hi: "सिर्फ़ ड्राफ्ट बिल अप्रूव हो सकता है", hinglish: "Sirf draft bill approve ho sakta hai" }, { billId });
  const fy = financialYear(tx.now);
  const invoiceNumber = formatInvoiceNumber(tx.look.catalog.business.invoicePrefix, fy, nextInvoiceSerial(tx.db, fy));
  const bill = updateBill(tx.db, billId, { status: "APPROVED", approvedBy, approvedAt: tx.now, invoiceNumber });
  txBill(tx, bill);
  txEvent(tx, { tripId: bill.tripId, type: "BILL_APPROVED", actor: approvedBy, payload: { billId, invoiceNumber, total: bill.total } });
  const trip = transition(tx, bill.tripId, "BILLED", { actor: approvedBy, payload: { billId, invoiceNumber } });
  sendAll(tx, trip.id, planBill(tx.look, { billId, customerId: trip.customerId, invoiceNumber, total: bill.total }), skip, approvedBy);
  return { bill, trip };
}

/** Edits a DRAFT's quantity / rate / notes and recalculates. */
export function editBill(tx: Tx, billId: string, patch: { quantityTons?: number; ratePerTon?: number; notes?: string }, actor: Actor = "ACCOUNTANT"): Bill {
  const current = requireBill(tx.db, billId);
  if (current.status !== "DRAFT") {
    throw new AppError(
      current.status === "APPROVED" ? "BILL_ALREADY_APPROVED" : "INVALID_TRANSITION",
      "Only a draft bill can be edited",
      { hi: "सिर्फ़ ड्राफ्ट बिल बदला जा सकता है", hinglish: "Sirf draft bill badla ja sakta hai" },
      { billId, status: current.status },
    );
  }
  const trip = requireTrip(tx.db, current.tripId);
  const quantityTons = patch.quantityTons ?? current.quantityTons;
  const ratePerTon = patch.ratePerTon ?? current.ratePerTon;
  const { interState: _inter, ...amounts } = billAmounts(tx, trip, quantityTons, ratePerTon);
  void _inter;
  const bill = updateBill(tx.db, billId, { quantityTons, ratePerTon, ...amounts, notes: patch.notes ?? current.notes });
  txEvent(tx, { tripId: trip.id, type: "BILL_EDITED", actor, payload: { billId, quantityTons, ratePerTon, total: bill.total } });
  txTrip(tx, trip);
  return txBill(tx, bill);
}

/** Rejects a DRAFT with a note; the trip goes back to LOADING (section 12.2). */
export function rejectBill(tx: Tx, billId: string, note: string, rejectedBy: ApproverRole): { bill: Bill; trip: Trip } {
  const current = requireBill(tx.db, billId);
  if (current.status !== "DRAFT") throw new AppError("INVALID_TRANSITION", "Only a draft bill can be rejected", { hi: "सिर्फ़ ड्राफ्ट बिल रिजेक्ट हो सकता है", hinglish: "Sirf draft bill reject ho sakta hai" }, { billId });
  const bill = updateBill(tx.db, billId, { status: "REJECTED", notes: note });
  txBill(tx, bill);
  txEvent(tx, { tripId: bill.tripId, type: "BILL_REJECTED", actor: rejectedBy, payload: { billId, note } });
  const trip = transition(tx, bill.tripId, "LOADING", { actor: rejectedBy, payload: { billId, reason: "bill rejected", note } });
  return { bill, trip };
}

// ── Dispatch and delivery ────────────────────────────────────────────────────

/** ETA = now + the site's route total (demo minutes scaled by DEMO_TIME_SCALE). */
export function etaFor(tx: Tx, siteId: string): string | null {
  const route = tx.look.route(tx.look.site(siteId).routeId);
  return route ? new Date(Date.parse(tx.now) + demoMinutesToMs(route.totalMinutes)).toISOString() : null;
}

/** BILLED → IN_TRANSIT; voice note to the driver and text to the receiver rep. */
export function dispatchTrip(tx: Tx, tripId: string, actor: Actor = "OWNER", skip: Skip = NO_SKIP): Trip {
  const before = requireTrip(tx.db, tripId);
  assertCanDispatch(before);
  const eta = etaFor(tx, before.siteId);
  const trip = transition(tx, tripId, "IN_TRANSIT", { actor, patch: { eta, lastLocation: "Plant" }, payload: { eta } });
  planCheckpoints(tx, trip);
  sendAll(tx, tripId, planDispatch(tx.look, trip, tx.now), skip, actor);
  return trip;
}

/** Dispatch refused (bill not approved): event + owner alert. Commit separately from the refusal. */
export function recordDispatchBlocked(tx: Tx, trip: Trip, actor: Actor = "OWNER"): void {
  const truck = tx.look.findTruck(trip.truckId)?.display ?? "गाड़ी";
  txEvent(tx, { tripId: trip.id, type: "DISPATCH_BLOCKED", actor, payload: { stage: trip.stage, reason: "BILL_NOT_APPROVED" } });
  txSend(tx, { tripId: trip.id, to: tx.look.owner(), msg: T.alertDispatchBlocked({ truck, tripHi: tx.look.tripLabel(trip).hi, tripEn: tx.look.tripLabel(trip).en }), key: "alert.dispatchBlocked", actor });
}

/**
 * IN_TRANSIT → AT_WEIGHBRIDGE; three-way messages: operator, receiver rep, driver. Allowed even if
 * some tolls were never crossed (short demos). Ends auto-run.
 */
export function arriveAtWeighbridge(tx: Tx, tripId: string, actor: Actor = "SYSTEM"): Trip {
  const before = requireTrip(tx.db, tripId);
  tx.db.prepare("DELETE FROM auto_runs WHERE trip_id = ?").run(tripId);
  const site = tx.look.site(before.siteId);
  const wb = tx.look.findWeighbridge(site.weighbridgeId);
  const trip = transition(tx, tripId, "AT_WEIGHBRIDGE", { actor, patch: { lastLocation: wb?.name ?? "Weighbridge", eta: null }, payload: { weighbridgeId: wb?.id ?? null } });
  txEvent(tx, { tripId, type: "ARRIVED_AT_WEIGHBRIDGE", actor, payload: { weighbridgeId: wb?.id ?? null } });
  const truck = tx.look.truck(trip.truckId).display;
  const driver = tx.look.driver(trip.driverId);
  const rep = tx.look.receiverRep(site);
  if (wb) txSend(tx, { tripId, to: tx.look.weighbridgeContact(wb), msg: T.arrivalToOperator({ operatorNameHi: wb.operatorNameHi, truck, en: { operator: wb.operatorName } }), key: "arrival.weighbridge", actor });
  txSend(tx, { tripId, to: rep, msg: T.arrivalToRep({ repName: rep.nameHi, truck, en: { rep: rep.name } }), key: "arrival.receiver", actor });
  txSend(tx, { tripId, to: tx.look.driverContact(driver), msg: T.arrivalToDriver({ driverHi: driver.nameHi, en: { driver: driver.name } }), key: "arrival.driver", actor });
  return trip;
}

/** Billed quantity to compare a weight with: the approved bill, else the ordered quantity. */
export function billedTons(tx: Tx, trip: Trip): number {
  const approved = billsForTrip(tx.db, trip.id).filter((b) => b.status === "APPROVED");
  return approved.length ? approved[approved.length - 1].quantityTons : trip.quantityTons;
}

/**
 * AT_WEIGHBRIDGE → WEIGHED with the operator's net weight. Receiver rep and driver get the weight;
 * more than 1% off the billed quantity → owner alert with both values and the difference in kg.
 */
export function recordWeight(tx: Tx, tripId: string, weightTons: number, actor: Actor = "WEIGHBRIDGE"): { trip: Trip; mismatch: boolean } {
  const before = requireTrip(tx.db, tripId);
  const billed = billedTons(tx, before);
  const trip = transition(tx, tripId, "WEIGHED", { actor, patch: { weighbridgeWeightTons: weightTons }, payload: { weightTons } });
  txEvent(tx, { tripId, type: "WEIGHT_REPORTED", actor, payload: { weightTons, billedTons: billed } });
  const site = tx.look.site(trip.siteId);
  const rep = tx.look.receiverRep(site);
  const driver = tx.look.driver(trip.driverId);
  const truck = tx.look.truck(trip.truckId).display;
  txSend(tx, { tripId, to: rep, msg: T.weightToRep({ repName: rep.nameHi, truck, weightTons, en: { rep: rep.name } }), key: "weight.receiver", actor });
  txSend(tx, { tripId, to: tx.look.driverContact(driver), msg: T.weightToDriver({ driverHi: driver.nameHi, weightTons, en: { driver: driver.name } }), key: "weight.driver", actor });
  const mismatch = Math.abs(weightTons - billed) / billed > 0.01;
  if (mismatch) {
    const diffKg = Math.round((weightTons - billed) * 1000);
    txEvent(tx, { tripId, type: "WEIGHT_MISMATCH", actor: "SYSTEM", payload: { weightTons, billedTons: billed, diffKg } });
    txSend(tx, { tripId, to: tx.look.owner(), msg: T.alertWeightMismatch({ truck, weightTons, billedTons: billed }), key: "alert.weightMismatch", actor: "SYSTEM" });
  }
  return { trip, mismatch };
}

/** WEIGHED → DELIVERED when the receiver rep confirms; owner alert. */
export function confirmDelivery(tx: Tx, tripId: string, actor: Actor = "RECEIVER_REP"): Trip {
  const trip = transition(tx, tripId, "DELIVERED", { actor, payload: {} });
  txEvent(tx, { tripId, type: "DELIVERY_CONFIRMED", actor, payload: {} });
  const rep = tx.look.receiverRep(tx.look.site(trip.siteId));
  const truck = tx.look.findTruck(trip.truckId)?.display ?? "गाड़ी";
  txSend(tx, { tripId, to: tx.look.owner(), msg: T.alertDeliveryConfirmed({ truck, tripHi: tx.look.tripLabel(trip).hi, tripEn: tx.look.tripLabel(trip).en, repName: rep.nameHi, repNameEn: rep.name }), key: "alert.delivered", actor: "SYSTEM" });
  return trip;
}

/** Cancels a trip before IN_TRANSIT. */
export function cancelTrip(tx: Tx, tripId: string, actor: Actor = "OWNER", reason = ""): Trip {
  return transition(tx, tripId, "CANCELLED", { actor, payload: { reason } });
}

