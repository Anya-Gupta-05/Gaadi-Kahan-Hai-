"use client";

import { useState } from "react";
import { postJson } from "@/lib/client/api";
import { fmtTime, ROLE_LABELS } from "@/lib/client/format";
import { usePollingState } from "@/lib/client/StateProvider";
import { speak } from "@/lib/client/tts";
import { CHAT_ROLES, type ChatRole, type Contact, type Message, type SimulatorReplyResult } from "@/lib/types";
import { CommandBox } from "./CommandBox";

const GROUPS: Record<ChatRole, { en: string; hi: string }> = {
  DRIVER: { en: "Drivers", hi: "ड्राइवर" },
  RECEIVER_REP: { en: "Receiver reps (per site)", hi: "साइट रिसीवर" },
  WEIGHBRIDGE: { en: "Weighbridge operators", hi: "कांटा ऑपरेटर" },
  CUSTOMER_MAIN: { en: "Customer main numbers", hi: "ग्राहक मुख्य नंबर" },
};

const HINTS: Record<ChatRole, string> = {
  DRIVER: "Driver replies are saved (location updates come in a later phase).",
  RECEIVER_REP: 'Try: "maal mil gaya" (after the truck is weighed)',
  WEIGHBRIDGE: 'Try: "MP 20 3333 net 30.2 ton" (when the truck is at the kanta)',
  CUSTOMER_MAIN: "The customer main number only receives the approved bill.",
};

const keyOf = (c: { role: ChatRole; id: string }) => `${c.role}:${c.id}`;

/** WhatsApp-style simulator of every contact (CLAUDE.md section 14.4). */
export function Simulator({ compact = false }: { compact?: boolean }) {
  const { data, refresh } = usePollingState();
  const [openKey, setOpenKey] = useState<string | null>(null);
  // Last message time seen per chat (in memory), for unread badges.
  const [seen, setSeen] = useState<Record<string, string>>({});

  const contacts = data?.contacts ?? [];
  const messages = data?.messages ?? [];
  const chatMessages = (c: Contact) => messages.filter((m) => m.contactRole === c.role && m.contactId === c.id);
  const unread = (c: Contact) => {
    if (keyOf(c) === openKey) return 0;
    const since = seen[keyOf(c)] ?? "";
    return chatMessages(c).filter((m) => m.direction === "OUT" && m.createdAt > since).length;
  };
  const open = contacts.find((c) => keyOf(c) === openKey) ?? null;

  function select(c: Contact | null) {
    // Mark the chat we are leaving (and the one we open) as read.
    const next = { ...seen };
    for (const x of [open, c]) {
      if (!x) continue;
      const last = chatMessages(x).at(-1)?.createdAt;
      if (last) next[keyOf(x)] = last;
    }
    setSeen(next);
    setOpenKey(c ? keyOf(c) : null);
  }

  return (
    <section aria-labelledby="sim-h" className="flex flex-col gap-3">
      <h2 id="sim-h" className={compact ? "text-xl font-bold" : "sr-only"}>
        WhatsApp simulator · चैट
      </h2>
      {/* Phase 6: per-trip controls (simulate next toll crossing, arrive at weighbridge, auto-run trip) go here. Hidden until built. */}
      <section hidden aria-hidden="true" data-phase="6" id="trip-controls" />
      {!data ? (
        <p className="text-stone-500">Loading…</p>
      ) : open ? (
        <ChatView contact={open} messages={chatMessages(open)} onBack={() => select(null)} onSent={() => refresh()} />
      ) : (
        <div className="flex flex-col gap-4">
          {CHAT_ROLES.map((role) => (
            <div key={role}>
              <h3 className="mb-1 font-semibold text-stone-700">
                {GROUPS[role].hi} · {GROUPS[role].en}
              </h3>
              <ul className="divide-y divide-stone-200 overflow-hidden rounded-xl border border-stone-300 bg-white">
                {(data.contactsByRole[role] ?? []).map((c) => {
                  const n = unread(c);
                  const last = chatMessages(c).at(-1);
                  return (
                    <li key={keyOf(c)}>
                      <button type="button" onClick={() => select(c)} className="flex min-h-14 w-full items-center gap-3 px-3 py-2 text-left hover:bg-stone-50">
                        <span className="flex-1">
                          <span className="block font-semibold">{c.name}</span>
                          <span className="block truncate text-sm text-stone-600">{last ? last.text : c.subtitle}</span>
                        </span>
                        {n > 0 && (
                          <span className="min-w-7 rounded-full bg-emerald-600 px-2 py-0.5 text-center text-sm font-bold text-white" aria-label={`${n} unread`}>
                            {n}
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function ChatView({ contact, messages, onBack, onSent }: { contact: Contact; messages: Message[]; onBack: () => void; onSent: () => Promise<void> }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  async function send(input: string) {
    setBusy(true);
    setNote(null);
    const res = await postJson<SimulatorReplyResult>("/api/simulator/reply", { contactRole: contact.role, contactId: contact.id, text: input });
    if (res.ok) {
      setText("");
      const r = res.data.result;
      // The system's reply is stored as a chat message; INFO for drivers/customers is only a note.
      if (r.kind === "INFO" && (contact.role === "DRIVER" || contact.role === "CUSTOMER_MAIN")) setNote(`${r.textHi} · ${r.textEn}`);
    } else setNote(res.error.messageHi ?? res.error.message);
    await onSent();
    setBusy(false);
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-3 rounded-xl bg-emerald-800 px-3 py-2 text-white">
        <button type="button" onClick={onBack} className="min-h-11 rounded-lg px-2 text-lg" aria-label="Back to chats">
          ←
        </button>
        <div>
          <p className="font-bold">{contact.name}</p>
          <p className="text-sm opacity-90">
            {ROLE_LABELS[contact.role].en} · {contact.subtitle} · {contact.phone}
          </p>
        </div>
      </div>
      <ol className="flex min-h-48 flex-col gap-2 rounded-xl bg-[#ece5dd] p-3" aria-label="Messages">
        {messages.length === 0 && <li className="self-center text-stone-600">No messages yet</li>}
        {messages.map((m) => (
          <li key={m.id} className={`max-w-[85%] rounded-xl px-3 py-2 shadow-sm ${m.direction === "OUT" ? "self-start bg-white" : "self-end bg-[#dcf8c6]"}`}>
            {m.kind === "VOICE_NOTE" && (
              <button type="button" onClick={() => speak(m.text)} className="mb-1 flex min-h-11 items-center gap-2 rounded-full bg-emerald-700 px-4 font-semibold text-white">
                ▶ Play voice note · सुनें
              </button>
            )}
            {m.kind === "DOCUMENT" && m.documentUrl && (
              <a href={m.documentUrl} target="_blank" rel="noreferrer" className="mb-1 flex min-h-11 items-center gap-2 rounded-lg border border-stone-300 bg-stone-50 px-3 font-semibold">
                📄 Bill PDF
              </a>
            )}
            <p className={m.kind === "VOICE_NOTE" ? "text-sm text-stone-700" : ""}>{m.text}</p>
            <p className="text-right text-xs text-stone-500">{fmtTime(m.createdAt)}</p>
          </li>
        ))}
      </ol>
      <p className="text-sm text-stone-600">{HINTS[contact.role]}</p>
      {note && (
        <p role="status" className="rounded-lg bg-stone-100 px-3 py-2 text-sm">
          {note}
        </p>
      )}
      <CommandBox id={`reply-${contact.role}-${contact.id}`} label={`Reply as ${contact.name} · जवाब दीजिए`} value={text} onChange={setText} onSubmit={send} busy={busy} rows={2} />
    </div>
  );
}
