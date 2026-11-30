"use client";

import { useEffect, useRef, useState } from "react";
import { postJson } from "@/lib/client/api";
import { fmtTime } from "@/lib/client/format";
import { speak } from "@/lib/client/tts";
import { useLang } from "@/lib/i18n";
import type { ChatRole, Contact, Message, SimulatorReplyResult } from "@/lib/types";
import { CommandBox } from "../CommandBox";
import { Icon } from "../ui/Icon";
import { Avatar, useContactLine } from "./ChatList";

/** Example replies per role; tapping one fills the box (it never sends by itself). */
const SUGGESTIONS: Record<ChatRole, string[]> = {
  DRIVER: ["haan seth ji", "Sonkatch nikal gaye"],
  RECEIVER_REP: ["maal mil gaya"],
  WEIGHBRIDGE: ["MP 20 3333 net 30.2 ton", "MP 20 3333 net 29 ton"],
  CUSTOMER_MAIN: ["bill mil gaya, dhanyavaad"],
};

/**
 * One WhatsApp-style chat, seen from the contact's phone: messages from the business arrive on
 * the left (white), the contact's own replies sit on the right (green). Voice notes play with the
 * browser's Hindi voice.
 */
export function ChatView({ contact, messages, onBack, onSent, tall = false }: { contact: Contact; messages: Message[]; onBack?: () => void; onSent: () => Promise<void>; tall?: boolean }) {
  const { t, pick } = useLang();
  const line = useContactLine();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const end = useRef<HTMLLIElement>(null);

  // Keep the newest message in view when one arrives.
  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest" });
  }, [messages.length]);

  async function send(input: string) {
    setBusy(true);
    setNote(null);
    const res = await postJson<SimulatorReplyResult>("/api/simulator/reply", { contactRole: contact.role, contactId: contact.id, text: input });
    if (res.ok) {
      setText("");
      const r = res.data.result;
      // The system's reply is stored as a chat message; INFO for drivers/customers is only a note.
      if (r.kind === "INFO" && (contact.role === "DRIVER" || contact.role === "CUSTOMER_MAIN")) setNote(pick(r.textHi, r.textEn, r.textHinglish));
    } else setNote(pick(res.error.messageHi ?? res.error.message, res.error.message, res.error.messageHinglish));
    await onSent();
    setBusy(false);
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center gap-3 border-b border-line bg-card px-3 py-2">
        {onBack && (
          <button type="button" onClick={onBack} className="flex h-11 w-11 items-center justify-center rounded-full hover:bg-surface" aria-label={t("common.back")}>
            <Icon name="back" className="h-6 w-6" />
          </button>
        )}
        <Avatar role={contact.role} />
        <div className="min-w-0">
          <p className="truncate font-semibold">{contact.name}</p>
          <p className="truncate text-sm text-muted">
            {line(contact)} · {contact.phone}
          </p>
        </div>
      </div>

      <ol className={`flex flex-1 flex-col gap-2 overflow-y-auto bg-chat-bg p-3 ${tall ? "min-h-72" : "min-h-56"}`} aria-label={contact.name}>
        {messages.length === 0 && <li className="m-auto rounded-full bg-card/80 px-3 py-1 text-sm text-muted">{t("chats.empty")}</li>}
        {messages.map((m) => (
          <li key={m.id} className={`max-w-[85%] rounded-2xl px-3 py-2 shadow-sm ${m.direction === "OUT" ? "self-start rounded-tl-sm bg-card" : "self-end rounded-tr-sm bg-bubble-in"}`}>
            {m.kind === "VOICE_NOTE" && (
              <button type="button" onClick={() => speak(m.text)} className="mb-1.5 flex min-h-11 w-full items-center gap-3 rounded-full bg-road py-1 pr-4 pl-1 text-white">
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white/20">
                  <Icon name="play" className="h-4 w-4" />
                </span>
                <span className="font-semibold">{t("chats.play")}</span>
              </button>
            )}
            {m.kind === "DOCUMENT" && m.documentUrl && (
              <a href={m.documentUrl} target="_blank" rel="noreferrer" className="mb-1.5 flex min-h-11 items-center gap-2 rounded-xl border border-line bg-surface px-3 font-semibold">
                <Icon name="doc" className="h-5 w-5 text-danger" />
                {t("chats.pdf")}
              </a>
            )}
            <p lang={m.textLang} className={m.kind === "VOICE_NOTE" ? "text-sm text-muted" : ""}>
              {m.text}
            </p>
            <p className="text-right text-xs text-faint">{fmtTime(m.createdAt)}</p>
          </li>
        ))}
        <li ref={end} aria-hidden />
      </ol>

      <div className="flex flex-col gap-2 border-t border-line bg-card p-3">
        <p className="text-sm text-muted">{t(`chats.hint.${contact.role}`)}</p>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold text-muted">{t("chats.try")}</span>
          {SUGGESTIONS[contact.role].map((s) => (
            <button key={s} type="button" onClick={() => setText(s)} className="min-h-9 rounded-full border border-line bg-surface px-3 text-sm hover:border-road">
              {s}
            </button>
          ))}
        </div>
        {note && (
          <p role="status" className="rounded-lg bg-surface px-3 py-2 text-sm">
            {note}
          </p>
        )}
        <CommandBox
          id={`reply-${contact.role}-${contact.id}`}
          label={t("chats.replyAs", { name: contact.name })}
          value={text}
          onChange={setText}
          onSubmit={send}
          busy={busy}
          rows={1}
          compact
        />
      </div>
    </div>
  );
}
