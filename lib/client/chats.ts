/**
 * Chat helpers shared by the Console's live-chat panel and the Chats screen.
 *
 * "Seen" times live in a small module-level store (useSyncExternalStore), so a chat read on the
 * Console is also read on the Chats screen. It is in memory only: a reload starts fresh.
 */
"use client";

import { useSyncExternalStore } from "react";
import type { ChatRole, Contact, Message, StateResponse } from "../types";

export const chatKey = (c: { role: ChatRole; id: string }) => `${c.role}:${c.id}`;

let seen: Record<string, string> = {};
const listeners = new Set<() => void>();
const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => listeners.delete(cb);
};

/** Marks a chat as read up to its newest message. */
export function markSeen(key: string, lastAt: string | undefined) {
  if (!lastAt || (seen[key] ?? "") >= lastAt) return;
  seen = { ...seen, [key]: lastAt };
  listeners.forEach((l) => l());
}

export function useSeen(): Record<string, string> {
  return useSyncExternalStore(
    subscribe,
    () => seen,
    () => seen,
  );
}

export type ChatItem = {
  key: string;
  contact: Contact;
  messages: Message[];
  last: Message | null;
  unread: number;
};

/** Every chat with its messages, last message and unread count (business → contact messages). */
export function buildChats(data: StateResponse | null, seenAt: Record<string, string>): ChatItem[] {
  if (!data) return [];
  const byKey = new Map<string, Message[]>();
  for (const m of data.messages) {
    if (m.contactRole === "OWNER") continue;
    const k = `${m.contactRole}:${m.contactId}`;
    const list = byKey.get(k);
    if (list) list.push(m);
    else byKey.set(k, [m]);
  }
  return data.contacts.map((contact) => {
    const key = chatKey(contact);
    const messages = byKey.get(key) ?? [];
    const since = seenAt[key] ?? "";
    return {
      key,
      contact,
      messages,
      last: messages.at(-1) ?? null,
      unread: messages.filter((m) => m.direction === "OUT" && m.createdAt > since).length,
    };
  });
}

/** Chats that have messages, newest first. */
export const activeChats = (items: ChatItem[]) =>
  items.filter((c) => c.last).sort((a, b) => (b.last?.createdAt ?? "").localeCompare(a.last?.createdAt ?? ""));
