/**
 * CLAUDE.md section 6 — the ONLY place trip stages change.
 *
 *   ORDERED → LOADING → BILL_PENDING → BILLED → IN_TRANSIT → AT_WEIGHBRIDGE → WEIGHED → DELIVERED
 *   (any stage before IN_TRANSIT) → CANCELLED
 *   BILL_PENDING → LOADING only when the draft bill is rejected (section 12.2).
 *
 * Every transition writes a STAGE_CHANGED event (actor, from, to, payload) in the same DB
 * transaction as the stage update. Guards throw AppError with Hindi + English messages.
 */
import { AppError } from "../errors";
import type { Actor, Trip, TripStage } from "../types";
import { activeTripForTruck, billsForTrip, requireTrip, updateTrip } from "./repo";
import { txEvent, txTrip, type Tx } from "./tx";

export const ALLOWED_TRANSITIONS: Readonly<Record<TripStage, readonly TripStage[]>> = {
  ORDERED: ["LOADING", "CANCELLED"],
  LOADING: ["BILL_PENDING", "CANCELLED"],
  BILL_PENDING: ["BILLED", "LOADING", "CANCELLED"], // → LOADING = bill rejected
  BILLED: ["IN_TRANSIT", "CANCELLED"],
  IN_TRANSIT: ["AT_WEIGHBRIDGE"],
  AT_WEIGHBRIDGE: ["WEIGHED"],
  WEIGHED: ["DELIVERED"],
  DELIVERED: [],
  CANCELLED: [],
};

export function canTransition(from: TripStage, to: TripStage): boolean {
  return ALLOWED_TRANSITIONS[from].includes(to);
}

const PRE_BILLED: TripStage[] = ["ORDERED", "LOADING", "BILL_PENDING"];

// ── Guards (also used to pre-check a command before showing its card) ───────

/** Dispatch requires an approved bill (stage BILLED). */
export function assertCanDispatch(trip: Trip): void {
  if (trip.stage === "BILLED") return;
  if (PRE_BILLED.includes(trip.stage)) {
    throw new AppError("BILL_NOT_APPROVED", "Bill not approved yet", { hi: "बिल अभी अप्रूव नहीं हुआ है", hinglish: "Bill abhi approve nahi hua hai" }, { tripId: trip.id, stage: trip.stage });
  }
  throw new AppError("INVALID_TRANSITION", `Trip is already ${trip.stage}`, { hi: "यह गाड़ी पहले ही रवाना हो चुकी है", hinglish: "Yeh gaadi pehle hi ravana ho chuki hai" }, { tripId: trip.id, stage: trip.stage });
}

/** A truck can have only one active trip; the warning names the existing one. */
export function assertTruckFree(tx: Tx, truckId: string, exceptTripId?: string): void {
  const busy = activeTripForTruck(tx.db, truckId, exceptTripId);
  if (!busy) return;
  const truck = tx.look.findTruck(truckId)?.display ?? truckId;
  const label = tx.look.tripLabel(busy);
  throw new AppError(
    "TRUCK_BUSY",
    `Truck ${truck} is already on an active trip: ${label.en} (${busy.stage})`,
    { hi: `गाड़ी ${truck} पहले से एक चालू ट्रिप पर है: ${label.hi}`, hinglish: `Gaadi ${truck} pehle se ek chalu trip par hai: ${label.en}` },
    { truckId, tripId: busy.id, stage: busy.stage },
  );
}

/** A bill can be created only while loading, and never over an approved bill. */
export function assertCanBill(tx: Tx, trip: Trip): void {
  if (billsForTrip(tx.db, trip.id).some((b) => b.status === "APPROVED")) {
    throw new AppError(
      "BILL_ALREADY_APPROVED",
      "Bill already approved; edit it on the Bills screen",
      { hi: "बिल पहले ही अप्रूव हो चुका है; बदलाव Bills स्क्रीन पर कीजिए", hinglish: "Bill pehle hi approve ho chuka hai; badlav Bill screen par kijiye" },
      { tripId: trip.id },
    );
  }
  if (trip.stage !== "LOADING" && trip.stage !== "BILL_PENDING") {
    throw new AppError(
      "INVALID_TRANSITION",
      trip.stage === "ORDERED" ? "Assign a truck before billing" : `Cannot bill a trip that is ${trip.stage}`,
      trip.stage === "ORDERED"
        ? { hi: "पहले गाड़ी लोड करवाइए, फिर बिल बनेगा", hinglish: "Pehle gaadi load karwaiye, phir bill banega" }
        : { hi: "इस ट्रिप का बिल अभी नहीं बन सकता", hinglish: "Is trip ka bill abhi nahi ban sakta" },
      { tripId: trip.id, stage: trip.stage },
    );
  }
}

// ── Transition ───────────────────────────────────────────────────────────────

export type TransitionOptions = {
  actor: Actor;
  payload?: Record<string, unknown>;
  /** Other trip columns to update together with the stage (truck, driver, eta, weight…). */
  patch?: Partial<Omit<Trip, "id" | "stage" | "createdAt" | "updatedAt">>;
};

/** Moves a trip to `to`, checking the rules, and writes the STAGE_CHANGED event. */
export function transition(tx: Tx, tripId: string, to: TripStage, opts: TransitionOptions): Trip {
  return tx.db.transaction(() => {
    const trip = requireTrip(tx.db, tripId);
    const from = trip.stage;
    if (to === "IN_TRANSIT") assertCanDispatch(trip);
    if (!canTransition(from, to)) {
      throw new AppError("INVALID_TRANSITION", `Cannot move a trip from ${from} to ${to}`, { hi: "यह कदम अभी नहीं हो सकता", hinglish: "Yeh kadam abhi nahi ho sakta" }, { tripId, from, to });
    }
    const next = { ...trip, ...opts.patch };
    if (to === "LOADING") {
      if (!next.truckId || !next.driverId) {
        throw new AppError("VALIDATION_ERROR", "Loading needs a truck and a driver", { hi: "लोडिंग के लिए गाड़ी और ड्राइवर दोनों चाहिए", hinglish: "Loading ke liye gaadi aur driver dono chahiye" }, { tripId });
      }
      assertTruckFree(tx, next.truckId, tripId);
    }
    if (to === "BILL_PENDING" && !billsForTrip(tx.db, tripId).some((b) => b.status === "DRAFT")) {
      throw new AppError("INVALID_TRANSITION", "No draft bill for this trip", { hi: "इस ट्रिप का कोई ड्राफ्ट बिल नहीं है", hinglish: "Is trip ka koi draft bill nahi hai" }, { tripId });
    }
    if (to === "BILLED" && !billsForTrip(tx.db, tripId).some((b) => b.status === "APPROVED")) {
      throw new AppError("BILL_NOT_APPROVED", "Bill not approved yet", { hi: "बिल अभी अप्रूव नहीं हुआ है", hinglish: "Bill abhi approve nahi hua hai" }, { tripId });
    }
    if (to === "WEIGHED" && (next.weighbridgeWeightTons === null || next.weighbridgeWeightTons === undefined)) {
      throw new AppError("VALIDATION_ERROR", "Weighing needs the net weight", { hi: "नेट वज़न चाहिए", hinglish: "Net wazan chahiye" }, { tripId });
    }
    const updated = updateTrip(tx.db, tripId, { ...opts.patch, stage: to }, tx.now);
    txEvent(tx, { tripId, type: "STAGE_CHANGED", fromStage: from, toStage: to, actor: opts.actor, payload: opts.payload ?? {} });
    return txTrip(tx, updated);
  })();
}
