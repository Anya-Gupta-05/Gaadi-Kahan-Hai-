/**
 * Section 15 — tracking. On dispatch every toll point of the site's route gets an expected time
 * (dispatch + minutesFromDispatch, scaled by DEMO_TIME_SCALE) in the `checkpoints` table.
 *
 *  - crossToll: the next toll is crossed ("Next toll crossing" / auto-run): last location, ETA,
 *    TOLL_CROSSED event and a short update to the receiver rep.
 *  - recordLocation: a driver says where he is ("Sonkatch nikal gaye") — last location, the toll
 *    and the ones before it count as crossed, and any missed-checkpoint follow-up is cleared.
 *  - auto-run: a flag that POST /api/tick acts on (no background timers): tolls are crossed at
 *    their expected times, then the truck arrives at the weighbridge.
 *  - missed checkpoints (also from /api/tick): a toll not crossed 15 demo minutes after its time →
 *    "where are you?" to the driver; no reply 10 minutes later → ask once more; still none 30 minutes
 *    after the first ask → ONE owner alert with the last known location. A location reply clears it.
 */
import { demoMinutesToMs } from "../config";
import * as T from "../channels/templates";
import { AppError } from "../errors";
import { fuzzyWordMatch } from "../parser/entities";
import { matchKey, toAsciiDigits } from "../parser/text";
import type { Actor, Route, Trip } from "../types";
import { arriveAtWeighbridge } from "./actions";
import type { Lookup } from "./lookup";
import { listTrips, requireTrip, updateTrip } from "./repo";
import { txEvent, txSend, txTrip, type Tx } from "./tx";
import type Database from "better-sqlite3";

type Db = Database.Database;

export type Checkpoint = {
  tripId: string;
  idx: number;
  name: string;
  nameHi: string;
  minutesFromDispatch: number;
  expectedAt: string;
  crossedAt: string | null;
  clearedAt: string | null;
  askedAt: string | null;
  askedAgainAt: string | null;
  alertedAt: string | null;
};

type Row = Record<string, unknown>;
const fromRow = (r: Row): Checkpoint => ({
  tripId: String(r.trip_id),
  idx: Number(r.idx),
  name: String(r.name),
  nameHi: String(r.name_hi),
  minutesFromDispatch: Number(r.minutes_from_dispatch),
  expectedAt: String(r.expected_at),
  crossedAt: (r.crossed_at as string | null) ?? null,
  clearedAt: (r.cleared_at as string | null) ?? null,
  askedAt: (r.asked_at as string | null) ?? null,
  askedAgainAt: (r.asked_again_at as string | null) ?? null,
  alertedAt: (r.alerted_at as string | null) ?? null,
});

export const listCheckpoints = (db: Db, tripId: string): Checkpoint[] =>
  (db.prepare("SELECT * FROM checkpoints WHERE trip_id = ? ORDER BY idx").all(tripId) as Row[]).map(fromRow);

export const allCheckpoints = (db: Db): Checkpoint[] =>
  (db.prepare("SELECT * FROM checkpoints ORDER BY trip_id, idx").all() as Row[]).map(fromRow);

const COLUMNS: Record<string, string> = {
  expectedAt: "expected_at",
  crossedAt: "crossed_at",
  clearedAt: "cleared_at",
  askedAt: "asked_at",
  askedAgainAt: "asked_again_at",
  alertedAt: "alerted_at",
};
export function updateCheckpoint(db: Db, tripId: string, idx: number, patch: Partial<Pick<Checkpoint, "expectedAt" | "crossedAt" | "clearedAt" | "askedAt" | "askedAgainAt" | "alertedAt">>): void {
  const keys = Object.keys(patch) as (keyof typeof patch)[];
  if (!keys.length) return;
  db.prepare(`UPDATE checkpoints SET ${keys.map((k) => `${COLUMNS[k]} = @${k}`).join(", ")} WHERE trip_id = @tripId AND idx = @idx`).run({ ...patch, tripId, idx });
}

const at = (iso: string, demoMinutes: number) => new Date(Date.parse(iso) + demoMinutesToMs(demoMinutes)).toISOString();

/** Called on dispatch: one checkpoint per toll point of the site's route. */
export function planCheckpoints(tx: Tx, trip: Trip): Checkpoint[] {
  const route = tx.look.route(tx.look.site(trip.siteId).routeId);
  if (!route) return [];
  tx.db.prepare("DELETE FROM checkpoints WHERE trip_id = ?").run(trip.id);
  const insert = tx.db.prepare(
    "INSERT INTO checkpoints (trip_id, idx, name, name_hi, minutes_from_dispatch, expected_at) VALUES (?, ?, ?, ?, ?, ?)",
  );
  route.tollPoints.forEach((p, i) => insert.run(trip.id, i, p.name, p.nameHi, p.minutesFromDispatch, at(tx.now, p.minutesFromDispatch)));
  return listCheckpoints(tx.db, trip.id);
}

const routeOf = (tx: Tx, trip: Trip): Route | null => tx.look.route(tx.look.site(trip.siteId).routeId) ?? null;

/** ETA after a checkpoint: now + what is left of the route. */
function etaAfter(tx: Tx, trip: Trip, cp: Checkpoint): string | null {
  const route = routeOf(tx, trip);
  return route ? at(tx.now, Math.max(route.totalMinutes - cp.minutesFromDispatch, 0)) : trip.eta;
}

/**
 * Crosses the next toll (or the named one; earlier tolls then count as crossed too). Only IN_TRANSIT;
 * refused when no toll is left.
 */
export function crossToll(tx: Tx, tripId: string, actor: Actor = "OWNER", name?: string): { trip: Trip; checkpoint: Checkpoint } {
  const before = requireTrip(tx.db, tripId);
  const truck = tx.look.findTruck(before.truckId)?.display ?? "गाड़ी";
  if (before.stage !== "IN_TRANSIT") {
    throw new AppError("INVALID_TRANSITION", `${truck} is not on the road (stage ${before.stage})`, { hi: `${truck} अभी रास्ते में नहीं है`, hinglish: `${truck} abhi raaste mein nahi hai` }, { stage: before.stage });
  }
  const open = listCheckpoints(tx.db, tripId).filter((c) => !c.crossedAt);
  const cp = name ? open.find((c) => c.name === name) : open[0];
  if (!cp) {
    throw new AppError("INVALID_TRANSITION", `No toll left for ${truck} — use "Arrive at weighbridge"`, { hi: `${truck} के रास्ते में कोई टोल बाकी नहीं — "कांटे पर पहुँची" दबाइए`, hinglish: `${truck} ke raaste mein koi toll baaki nahi — "Kaante pe pahunchi" dabaiye` });
  }
  for (const c of open) if (c.idx <= cp.idx) updateCheckpoint(tx.db, tripId, c.idx, { crossedAt: tx.now });
  const eta = etaAfter(tx, before, cp);
  const trip = txTrip(tx, updateTrip(tx.db, tripId, { lastLocation: cp.name, eta }, tx.now));
  txEvent(tx, { tripId, type: "TOLL_CROSSED", actor, payload: { toll: cp.name, index: cp.idx, eta } });
  const rep = tx.look.receiverRep(tx.look.site(trip.siteId));
  txSend(tx, { tripId, to: rep, msg: T.tollUpdateToRep({ truck, tollHi: cp.nameHi, eta, now: tx.now, en: { toll: cp.name } }), key: "toll.receiver", actor });
  return { trip, checkpoint: { ...cp, crossedAt: tx.now } };
}

// ── Driver location replies ──────────────────────────────────────────────────

export type Place = { name: string; nameHi: string; routeId: string | null; idx: number | null };

const words = (s: string) =>
  toAsciiDigits(s.normalize("NFC"))
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter(Boolean)
    .map(matchKey);

/**
 * A toll or place named in a driver's message: the trip's own route first (so its index is known),
 * then any toll point in the catalog. Multi-word names ("Bhopal bypass") must appear in order.
 */
export function placeInText(look: Lookup, text: string, routeId: string | null): Place | null {
  const heard = words(text);
  const has = (alias: string) => {
    const a = words(alias);
    if (!a.length) return false;
    for (let i = 0; i + a.length <= heard.length; i++) if (a.every((w, k) => heard[i + k] === w || fuzzyWordMatch(heard[i + k], w))) return true;
    return false;
  };
  const routes = [...look.catalog.routes].sort((x, y) => (x.id === routeId ? -1 : y.id === routeId ? 1 : 0));
  let best: (Place & { len: number }) | null = null;
  for (const r of routes) {
    r.tollPoints.forEach((p, i) => {
      for (const alias of [p.name, p.nameHi, ...p.aliases]) {
        const len = words(alias).length;
        // "Bhopal bypass" beats "bypass"; the trip's own route wins ties.
        if (has(alias) && (!best || len > best.len)) best = { name: p.name, nameHi: p.nameHi, routeId: r.id, idx: r.id === routeId ? i : null, len };
      }
    });
  }
  if (!best) return null;
  const { len: _len, ...place } = best as Place & { len: number };
  void _len;
  return place;
}

/**
 * A driver's location update for his trip on the road: last location; on the trip's own route the
 * named toll and the ones before it count as crossed; every overdue checkpoint's follow-up is cleared.
 */
export function recordLocation(tx: Tx, tripId: string, place: Place, actor: Actor = "DRIVER"): Trip {
  const before = requireTrip(tx.db, tripId);
  const cps = listCheckpoints(tx.db, tripId);
  const own = place.idx !== null ? cps.find((c) => c.idx === place.idx) : undefined;
  for (const c of cps) {
    if (own && c.idx <= own.idx && !c.crossedAt) updateCheckpoint(tx.db, tripId, c.idx, { crossedAt: tx.now });
    else if (!c.crossedAt && !c.clearedAt && Date.parse(c.expectedAt) <= Date.parse(tx.now)) updateCheckpoint(tx.db, tripId, c.idx, { clearedAt: tx.now });
  }
  const eta = own ? etaAfter(tx, before, own) : before.eta;
  const trip = txTrip(tx, updateTrip(tx.db, tripId, { lastLocation: place.name, eta }, tx.now));
  txEvent(tx, { tripId, type: "LOCATION_UPDATED", actor, payload: { place: place.name, crossed: own ? own.name : null } });
  return trip;
}

// ── Auto-run ────────────────────────────────────────────────────────────────

export const isAutoRun = (db: Db, tripId: string): boolean => Boolean(db.prepare("SELECT 1 FROM auto_runs WHERE trip_id = ?").get(tripId));
export const autoRunTripIds = (db: Db): Set<string> => new Set((db.prepare("SELECT trip_id FROM auto_runs").all() as { trip_id: string }[]).map((r) => r.trip_id));

/**
 * Starts or stops auto-run. Starting a trip whose next toll is already overdue (dispatched long ago)
 * moves the remaining tolls forward so the first comes in 5 demo minutes, keeping their spacing.
 */
export function setAutoRun(tx: Tx, tripId: string, on: boolean, actor: Actor = "OWNER"): Trip {
  const trip = requireTrip(tx.db, tripId);
  if (!on) {
    tx.db.prepare("DELETE FROM auto_runs WHERE trip_id = ?").run(tripId);
    return trip;
  }
  if (trip.stage !== "IN_TRANSIT") {
    const truck = tx.look.findTruck(trip.truckId)?.display ?? "गाड़ी";
    throw new AppError("INVALID_TRANSITION", `${truck} is not on the road`, { hi: `${truck} अभी रास्ते में नहीं है`, hinglish: `${truck} abhi raaste mein nahi hai` }, { stage: trip.stage });
  }
  const open = listCheckpoints(tx.db, tripId).filter((c) => !c.crossedAt);
  const late = open.length ? Date.parse(tx.now) + demoMinutesToMs(5) - Date.parse(open[0].expectedAt) : 0;
  if (late > 0) for (const c of open) updateCheckpoint(tx.db, tripId, c.idx, { expectedAt: new Date(Date.parse(c.expectedAt) + late).toISOString(), askedAt: null, askedAgainAt: null });
  tx.db.prepare("INSERT OR REPLACE INTO auto_runs (trip_id, started_at) VALUES (?, ?)").run(tripId, tx.now);
  txEvent(tx, { tripId, type: "AUTO_RUN_STARTED", actor, payload: { shiftedMs: Math.max(late, 0) } });
  return trip;
}

/** When the truck reaches the weighbridge: when the last toll was crossed (or was due) + the rest of the route. */
function arrivalDue(tx: Tx, trip: Trip, cps: Checkpoint[]): number {
  const route = routeOf(tx, trip);
  const last = cps[cps.length - 1];
  if (!last) return Date.parse(tx.now);
  const passed = Date.parse(last.crossedAt ?? last.expectedAt);
  return passed + demoMinutesToMs(Math.max((route?.totalMinutes ?? last.minutesFromDispatch) - last.minutesFromDispatch, 0));
}

/** Tick step: crosses due tolls of auto-run trips one at a time, in order, then arrives. Idempotent. */
export function runAutoRuns(tx: Tx): void {
  const ids = autoRunTripIds(tx.db);
  if (!ids.size) return;
  for (const trip of listTrips(tx.db).filter((t) => ids.has(t.id))) {
    if (trip.stage !== "IN_TRANSIT") {
      tx.db.prepare("DELETE FROM auto_runs WHERE trip_id = ?").run(trip.id);
      continue;
    }
    const cps = listCheckpoints(tx.db, trip.id);
    for (const c of cps) {
      if (c.crossedAt) continue;
      if (Date.parse(c.expectedAt) > Date.parse(tx.now)) break;
      crossToll(tx, trip.id, "SYSTEM", c.name);
    }
    const left = listCheckpoints(tx.db, trip.id).filter((c) => !c.crossedAt);
    if (!left.length && Date.parse(tx.now) >= arrivalDue(tx, trip, cps)) {
      arriveAtWeighbridge(tx, trip.id, "SYSTEM");
      tx.db.prepare("DELETE FROM auto_runs WHERE trip_id = ?").run(trip.id);
    }
  }
}

// ── Missed checkpoints ───────────────────────────────────────────────────────

/** Demo minutes (section 15). */
export const MISSED_AFTER = 15;
export const ASK_AGAIN_AFTER = 10;
export const ALERT_AFTER = 30;

/**
 * Tick step for trips on the road. Only the first toll not yet crossed or answered is followed up,
 * so a silent driver gets one question per step, not one per toll; once the owner has been alerted
 * the trip stays quiet until the driver replies or a toll is crossed. Idempotent: every step is
 * stamped on the checkpoint (asked_at, asked_again_at, alerted_at) and never repeated.
 */
export function followUpMissedCheckpoints(tx: Tx): void {
  const now = Date.parse(tx.now);
  const due = (iso: string, minutes: number) => now >= Date.parse(iso) + demoMinutesToMs(minutes);
  for (const trip of listTrips(tx.db).filter((t) => t.stage === "IN_TRANSIT")) {
    const cp = listCheckpoints(tx.db, trip.id).find((c) => !c.crossedAt && !c.clearedAt);
    if (!cp || cp.alertedAt) continue;
    const driver = tx.look.findDriver(trip.driverId);
    if (!driver) continue;
    const truck = tx.look.findTruck(trip.truckId)?.display ?? "गाड़ी";
    const ask = (key: string) =>
      txSend(tx, { tripId: trip.id, to: tx.look.driverContact(driver), msg: T.whereAreYouToDriver({ driverHi: driver.nameHi, en: { driver: driver.name } }), key, actor: "SYSTEM" });

    if (!cp.askedAt) {
      if (!due(cp.expectedAt, MISSED_AFTER)) continue;
      updateCheckpoint(tx.db, trip.id, cp.idx, { askedAt: tx.now });
      txEvent(tx, { tripId: trip.id, type: "CHECKPOINT_MISSED", actor: "SYSTEM", payload: { toll: cp.name, expectedAt: cp.expectedAt } });
      ask("checkpoint.ask");
      txEvent(tx, { tripId: trip.id, type: "DRIVER_PINGED", actor: "SYSTEM", payload: { toll: cp.name, attempt: 1 } });
      continue;
    }
    if (!cp.askedAgainAt && due(cp.askedAt, ASK_AGAIN_AFTER) && !due(cp.askedAt, ALERT_AFTER)) {
      updateCheckpoint(tx.db, trip.id, cp.idx, { askedAgainAt: tx.now });
      ask("checkpoint.askAgain");
      txEvent(tx, { tripId: trip.id, type: "DRIVER_PINGED", actor: "SYSTEM", payload: { toll: cp.name, attempt: 2 } });
      continue;
    }
    if (due(cp.askedAt, ALERT_AFTER)) {
      updateCheckpoint(tx.db, trip.id, cp.idx, { alertedAt: tx.now, askedAgainAt: cp.askedAgainAt ?? tx.now });
      txEvent(tx, { tripId: trip.id, type: "OWNER_ALERTED", actor: "SYSTEM", payload: { toll: cp.name, lastLocation: trip.lastLocation } });
      txSend(tx, {
        tripId: trip.id,
        to: tx.look.owner(),
        msg: T.alertMissedCheckpoint({ truck, driverHi: driver.nameHi, driverEn: driver.name, lastLocation: trip.lastLocation }),
        key: "alert.missedCheckpoint",
        actor: "SYSTEM",
      });
    }
  }
}

