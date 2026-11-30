/**
 * Reads and writes for trips, bills, events, messages and pending commands.
 * Every function takes the connection explicitly so callers control the transaction.
 */
import type Database from "better-sqlite3";
import {
  fromBillRow,
  fromEventRow,
  fromMessageRow,
  fromPendingCommandRow,
  fromTripRow,
  insertSql,
  toBillRow,
  toEventRow,
  toPendingCommandRow,
  toTripRow,
} from "../db/rows";
import { newId } from "../db";
import { notFound } from "../errors";
import {
  ACTIVE_TRIP_STAGES,
  OWNER_CONTACT_ID,
  type Bill,
  type CommandSource,
  type ExecutionResult,
  type Message,
  type PendingCommand,
  type Trip,
  type TripEvent,
} from "../types";

type Db = Database.Database;
type Row = Record<string, unknown>;

const ACTIVE_SQL = `(${ACTIVE_TRIP_STAGES.map((s) => `'${s}'`).join(",")})`;

// ── Trips ──────────────────────────────────────────────────────────────────

export function getTrip(db: Db, id: string): Trip | null {
  const row = db.prepare("SELECT * FROM trips WHERE id = ?").get(id) as Row | undefined;
  return row ? fromTripRow(row) : null;
}

export function requireTrip(db: Db, id: string): Trip {
  const t = getTrip(db, id);
  if (!t) throw notFound("Trip", id, { hi: "ट्रिप नहीं मिली", hinglish: "Trip nahi mili" });
  return t;
}

export function insertTrip(db: Db, trip: Trip): Trip {
  const row = toTripRow(trip);
  db.prepare(insertSql("trips", row)).run(row);
  return trip;
}

/** Updates columns of a trip (never the id) and bumps updated_at. */
export function updateTrip(db: Db, id: string, patch: Partial<Omit<Trip, "id">>, now: string): Trip {
  const current = requireTrip(db, id);
  const next: Trip = { ...current, ...patch, id, updatedAt: now };
  const row = toTripRow(next);
  const cols = Object.keys(row).filter((c) => c !== "id");
  db.prepare(`UPDATE trips SET ${cols.map((c) => `${c} = @${c}`).join(", ")} WHERE id = @id`).run(row);
  return next;
}

export const listTrips = (db: Db): Trip[] =>
  (db.prepare("SELECT * FROM trips ORDER BY created_at DESC, id DESC").all() as Row[]).map(fromTripRow);

export const listActiveTrips = (db: Db): Trip[] =>
  (db.prepare(`SELECT * FROM trips WHERE stage IN ${ACTIVE_SQL} ORDER BY created_at, id`).all() as Row[]).map(fromTripRow);

/** The active trip a truck is on, other than `exceptTripId`. */
export function activeTripForTruck(db: Db, truckId: string, exceptTripId?: string): Trip | null {
  const row = db
    .prepare(`SELECT * FROM trips WHERE truck_id = ? AND stage IN ${ACTIVE_SQL} AND id != ? ORDER BY created_at LIMIT 1`)
    .get(truckId, exceptTripId ?? "") as Row | undefined;
  return row ? fromTripRow(row) : null;
}

// ── Bills ──────────────────────────────────────────────────────────────────

export function getBill(db: Db, id: string): Bill | null {
  const row = db.prepare("SELECT * FROM bills WHERE id = ?").get(id) as Row | undefined;
  return row ? fromBillRow(row) : null;
}

export function requireBill(db: Db, id: string): Bill {
  const b = getBill(db, id);
  if (!b) throw notFound("Bill", id, { hi: "बिल नहीं मिला", hinglish: "Bill nahi mila" });
  return b;
}

export function insertBill(db: Db, bill: Bill): Bill {
  const row = toBillRow(bill);
  db.prepare(insertSql("bills", row)).run(row);
  return bill;
}

export function updateBill(db: Db, id: string, patch: Partial<Omit<Bill, "id">>): Bill {
  const next: Bill = { ...requireBill(db, id), ...patch, id };
  const row = toBillRow(next);
  const cols = Object.keys(row).filter((c) => c !== "id");
  db.prepare(`UPDATE bills SET ${cols.map((c) => `${c} = @${c}`).join(", ")} WHERE id = @id`).run(row);
  return next;
}

export const billsForTrip = (db: Db, tripId: string): Bill[] =>
  (db.prepare("SELECT * FROM bills WHERE trip_id = ? ORDER BY created_at, id").all(tripId) as Row[]).map(fromBillRow);

export const listBills = (db: Db): Bill[] =>
  (db.prepare("SELECT * FROM bills ORDER BY created_at DESC, id DESC").all() as Row[]).map(fromBillRow);

/** Next invoice serial for a financial year, taken inside the caller's transaction. */
export function nextInvoiceSerial(db: Db, fy: string): number {
  const row = db
    .prepare(
      `INSERT INTO invoice_counters (fy, last_number) VALUES (?, 1)
       ON CONFLICT(fy) DO UPDATE SET last_number = last_number + 1
       RETURNING last_number`,
    )
    .get(fy) as { last_number: number };
  return row.last_number;
}

// ── Events and messages ────────────────────────────────────────────────────

export type NewEvent = Omit<TripEvent, "id" | "createdAt" | "fromStage" | "toStage" | "payload"> &
  Partial<Pick<TripEvent, "fromStage" | "toStage" | "payload">>;

export function insertEvent(db: Db, e: NewEvent, now: string): TripEvent {
  const event: TripEvent = {
    id: newId("evt"),
    tripId: e.tripId,
    type: e.type,
    fromStage: e.fromStage ?? null,
    toStage: e.toStage ?? null,
    payload: e.payload ?? {},
    actor: e.actor,
    createdAt: now,
  };
  const row = toEventRow(event);
  db.prepare(insertSql("events", row)).run(row);
  return event;
}

export const eventsSince = (db: Db, since?: string): TripEvent[] =>
  (db.prepare("SELECT * FROM events WHERE created_at > ? ORDER BY created_at, rowid").all(since ?? "") as Row[]).map(fromEventRow);

export const eventsForTrip = (db: Db, tripId: string): TripEvent[] =>
  (db.prepare("SELECT * FROM events WHERE trip_id = ? ORDER BY created_at, rowid").all(tripId) as Row[]).map(fromEventRow);

export const messagesSince = (db: Db, since?: string): Message[] =>
  (db.prepare("SELECT * FROM messages WHERE created_at > ? ORDER BY created_at, rowid").all(since ?? "") as Row[]).map(fromMessageRow);

export const ownerAlerts = (db: Db, limit = 50): Message[] =>
  (
    db
      .prepare("SELECT * FROM messages WHERE contact_role = 'OWNER' AND contact_id = ? ORDER BY created_at DESC, rowid DESC LIMIT ?")
      .all(OWNER_CONTACT_ID, limit) as Row[]
  ).map(fromMessageRow);

// ── Pending commands ───────────────────────────────────────────────────────

/** Canonical JSON for a source, so the same chat always maps to the same key. */
export function sourceKey(source: CommandSource): string {
  return JSON.stringify(source === "OWNER" ? "OWNER" : { contactRole: source.contactRole, contactId: source.contactId });
}

export function getPending(db: Db, id: string): PendingCommand | null {
  const row = db.prepare("SELECT * FROM pending_commands WHERE id = ?").get(id) as Row | undefined;
  return row ? fromPendingCommandRow(row) : null;
}

export function requirePending(db: Db, id: string): PendingCommand {
  const p = getPending(db, id);
  if (!p) throw notFound("Pending command", id, { hi: "यह कमांड नहीं मिली", hinglish: "Yeh command nahi mili" });
  return p;
}

/** The open (AWAITING_*) pending command for a source, if any. */
export function openPendingFor(db: Db, source: CommandSource): PendingCommand | null {
  const row = db
    .prepare(
      `SELECT * FROM pending_commands WHERE source = ? AND status IN ('AWAITING_CLARIFICATION','AWAITING_CONFIRMATION')
       ORDER BY created_at DESC, rowid DESC LIMIT 1`,
    )
    .get(sourceKey(source)) as Row | undefined;
  return row ? fromPendingCommandRow(row) : null;
}

export const listOpenPending = (db: Db): PendingCommand[] =>
  (
    db
      .prepare("SELECT * FROM pending_commands WHERE status IN ('AWAITING_CLARIFICATION','AWAITING_CONFIRMATION') ORDER BY created_at, rowid")
      .all() as Row[]
  ).map(fromPendingCommandRow);

/** Inserts or replaces a pending command row (same id → update). */
export function savePending(db: Db, p: PendingCommand): PendingCommand {
  const row = { ...toPendingCommandRow(p), source: sourceKey(p.source) };
  db.prepare(insertSql("pending_commands", row, "INSERT OR REPLACE")).run(row);
  return p;
}

export function setPendingStatus(db: Db, id: string, status: PendingCommand["status"]): void {
  db.prepare("UPDATE pending_commands SET status = ? WHERE id = ?").run(status, id);
}

export function getPendingResult(db: Db, id: string): ExecutionResult | null {
  const row = db.prepare("SELECT result FROM pending_commands WHERE id = ?").get(id) as { result: string | null } | undefined;
  return row?.result ? (JSON.parse(row.result) as ExecutionResult) : null;
}

/** Marks a pending command DONE with its result, only if it was still awaiting confirmation. */
export function completePending(db: Db, id: string, result: ExecutionResult): boolean {
  const info = db
    .prepare("UPDATE pending_commands SET status = 'DONE', result = ? WHERE id = ? AND status = 'AWAITING_CONFIRMATION'")
    .run(JSON.stringify(result), id);
  return info.changes === 1;
}
