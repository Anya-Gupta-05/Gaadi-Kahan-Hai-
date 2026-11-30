/**
 * Messaging layer (CLAUDE.md section 11). Nothing here sends a real WhatsApp message or SMS.
 *
 * - recordMessage(): writes one message to the `messages` table. It is synchronous so it can run
 *   inside the same DB transaction as the state change that caused it (a stage change and its
 *   messages are saved together or not at all).
 * - SimulatedChannel: the MessageChannel used by the prototype; the simulator screen reads the
 *   `messages` table.
 * - WhatsAppChannel: stub only.
 */
import type Database from "better-sqlite3";
import { insertSql, toMessageRow } from "../db/rows";
import { newId, nowIso } from "../db";
import type { Message, MessageKind, TextLang, ContactRole, MessageDirection } from "../types";

export type OutgoingMessage = {
  tripId: string | null;
  contactRole: ContactRole;
  contactId: string;
  text: string;
  textLang: TextLang;
  kind: MessageKind;
  documentUrl?: string | null;
  /** OUT (default) = from the business to the contact; IN = a reply from the contact. */
  direction?: MessageDirection;
  /** Owner alerts only: English and Hinglish versions for the UI language switch. */
  textEn?: string | null;
  textHinglish?: string | null;
};

export interface MessageChannel {
  send(msg: OutgoingMessage): Promise<void>;
}

/** Writes a message row and returns it. Safe to call inside a transaction. */
export function recordMessage(db: Database.Database, msg: OutgoingMessage, now: string = nowIso()): Message {
  const message: Message = {
    id: newId("msg"),
    tripId: msg.tripId,
    contactRole: msg.contactRole,
    contactId: msg.contactId,
    direction: msg.direction ?? "OUT",
    text: msg.text,
    textLang: msg.textLang,
    kind: msg.kind,
    documentUrl: msg.documentUrl ?? null,
    createdAt: now,
    textEn: msg.textEn ?? null,
    textHinglish: msg.textHinglish ?? null,
  };
  const row = toMessageRow(message);
  db.prepare(insertSql("messages", row)).run(row);
  return message;
}

/** Simulated WhatsApp: messages are stored and shown in the simulator chats. */
export class SimulatedChannel implements MessageChannel {
  constructor(private readonly db: Database.Database) {}

  async send(msg: OutgoingMessage): Promise<void> {
    recordMessage(this.db, msg);
  }
}

/**
 * Stub — NOT implemented. A real adapter would use the WhatsApp Business (Cloud) API: send
 * approved message templates to the contact's number, upload voice notes as audio media and the
 * bill PDF as a document, and receive replies through a webhook that feeds
 * POST /api/simulator/reply. It would deliver rows recorded by recordMessage() after the DB
 * transaction commits, so a failed delivery never rolls back a stage change.
 */
export class WhatsAppChannel implements MessageChannel {
  async send(): Promise<void> {
    throw new Error("WhatsAppChannel is not implemented in this prototype (messages are simulated).");
  }
}
