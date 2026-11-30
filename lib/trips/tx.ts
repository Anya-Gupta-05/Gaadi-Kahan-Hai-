/**
 * A unit of work: the DB connection, "now", master-data lookups, and everything written so far
 * (so an ExecutionResult can report exactly what one confirmation changed). Use inside
 * db.transaction(...) so all writes commit together.
 */
import type Database from "better-sqlite3";
import { recordMessage } from "../channels";
import type { Rendered } from "../channels/templates";
import { getCatalog, nowIso } from "../db";
import type { Actor, Bill, ExecutionResult, Message, Trip, TripEvent } from "../types";
import { makeLookup, type Lookup, type Recipient } from "./lookup";
import { insertEvent, type NewEvent } from "./repo";

export type Tx = {
  db: Database.Database;
  now: string;
  look: Lookup;
  out: { trips: Map<string, Trip>; bills: Map<string, Bill>; messages: Message[]; events: TripEvent[] };
};

export function makeTx(db: Database.Database, now: string = nowIso()): Tx {
  return { db, now, look: makeLookup(getCatalog(db)), out: { trips: new Map(), bills: new Map(), messages: [], events: [] } };
}

export function txEvent(tx: Tx, e: NewEvent): TripEvent {
  const event = insertEvent(tx.db, e, tx.now);
  tx.out.events.push(event);
  return event;
}

export function txTrip(tx: Tx, trip: Trip): Trip {
  tx.out.trips.set(trip.id, trip);
  return trip;
}

export function txBill(tx: Tx, bill: Bill): Bill {
  tx.out.bills.set(bill.id, bill);
  return bill;
}

/**
 * Sends one templated message to a recipient, unless its card key is in `skip` (then a
 * MESSAGE_SKIPPED event records that the owner unticked it).
 */
export function txSend(
  tx: Tx,
  opts: { tripId: string; to: Recipient; msg: Rendered; key: string; skip?: ReadonlySet<string>; actor?: Actor },
): Message | null {
  if (opts.skip?.has(opts.key)) {
    txEvent(tx, { tripId: opts.tripId, type: "MESSAGE_SKIPPED", actor: opts.actor ?? "OWNER", payload: { key: opts.key, contactRole: opts.to.contactRole, contactId: opts.to.contactId } });
    return null;
  }
  const message = recordMessage(
    tx.db,
    { tripId: opts.tripId, contactRole: opts.to.contactRole, contactId: opts.to.contactId, text: opts.msg.text, textLang: opts.msg.textLang, kind: opts.msg.kind, documentUrl: opts.msg.documentUrl ?? null, textEn: opts.msg.textEn ?? null, textHinglish: opts.msg.textHinglish ?? null },
    tx.now,
  );
  tx.out.messages.push(message);
  return message;
}

export function toResult(tx: Tx, noticeHi: string, noticeEn: string, noticeHinglish: string = noticeEn): ExecutionResult {
  const trips = [...tx.out.trips.values()];
  return {
    trips,
    bills: [...tx.out.bills.values()],
    messages: tx.out.messages,
    events: tx.out.events,
    noticeHi,
    noticeEn,
    noticeHinglish,
    stage: trips.length ? trips[trips.length - 1].stage : null,
  };
}
