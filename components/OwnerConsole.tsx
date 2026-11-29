"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { postJson } from "@/lib/client/api";
import { fmtDateTime } from "@/lib/client/format";
import { usePollingState } from "@/lib/client/StateProvider";
import { speak } from "@/lib/client/tts";
import type { CancelResult, CommandResult, ExecutionResult, PendingCommand } from "@/lib/types";
import { CommandBox } from "./CommandBox";
import { ClarificationView, ConfirmationView } from "./PendingArea";
import { WisprHelp } from "./WisprHelp";

/** Demo commands from CLAUDE.md section 18, steps 1–4. Chips fill the box; they never submit. */
const EXAMPLES = [
  "Sharma ji ka order, Kolar wali site, 70 mm gitti 30 ton, kal subah tak",
  "MP 20 3333 pe load karo, Ramesh chalayega",
  "MP 20 3333, 70 mm, 30 ton, 61 rupaye",
  "MP 20 3333 nikal gayi",
];

type Notice =
  | { kind: "info"; hi: string; en: string }
  | { kind: "done"; hi: string; en: string; sent: number }
  | { kind: "blocked"; hi: string; en: string; heard?: string }
  | { kind: "noise"; hi: string; en: string; heard: string };

export function OwnerConsole() {
  const { data, refresh } = usePollingState();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  // The pending command returned by our last request, shown until the next poll catches up.
  const [optimistic, setOptimistic] = useState<PendingCommand | null | undefined>(undefined);
  // Unticked message keys, valid only for the card version they were made on.
  const [selection, setSelection] = useState<{ cardKey: string; skipped: string[] } | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);

  const pending = optimistic !== undefined ? optimistic : (data?.pending ?? null);
  const card = pending?.status === "AWAITING_CONFIRMATION" ? (pending.card ?? null) : null;
  const clarification = pending?.status === "AWAITING_CLARIFICATION" ? pending.clarification : null;
  const cardKey = card ? `${card.pendingId}|${card.messages.map((m) => `${m.key}:${m.selected}`).join(",")}` : "";
  const skipped = new Set(
    selection && selection.cardKey === cardKey ? selection.skipped : (card?.messages.filter((m) => !m.selected).map((m) => m.key) ?? []),
  );

  async function settle(next: PendingCommand | null | undefined) {
    setOptimistic(next);
    await refresh();
    setOptimistic(undefined);
  }

  async function confirm(pendingId: string) {
    setConfirming(true);
    const res = await postJson<ExecutionResult>(`/api/command/${pendingId}/confirm`, { skipMessages: [...skipped] });
    if (res.ok) setNotice({ kind: "done", hi: res.data.noticeHi, en: res.data.noticeEn, sent: res.data.messages.length });
    else setNotice({ kind: "blocked", hi: res.error.messageHi ?? res.error.message, en: res.error.message });
    await settle(res.ok ? null : undefined);
    setConfirming(false);
  }

  async function cancel(pendingId: string) {
    const res = await postJson<CancelResult>(`/api/command/${pendingId}/cancel`);
    if (res.ok) setNotice({ kind: "info", hi: "कमांड रद्द कर दी", en: "Cancelled" });
    await settle(res.ok ? null : undefined);
  }

  async function submit(input: string) {
    setBusy(true);
    setNotice(null);
    const res = await postJson<CommandResult>("/api/command", { text: input, source: "OWNER" });
    if (!res.ok) {
      setNotice({ kind: "blocked", hi: res.error.messageHi ?? res.error.message, en: res.error.message });
      setBusy(false);
      return;
    }
    const r = res.data;
    let clear = true;
    switch (r.kind) {
      case "CONFIRMATION":
        await settle(r.pending);
        break;
      case "CLARIFICATION":
        speak(r.clarification.questionHi);
        await settle(r.pending);
        break;
      case "CONFIRM_PENDING":
        await confirm(r.pendingId);
        break;
      case "CANCEL_PENDING":
        await cancel(r.pendingId);
        break;
      case "INFO":
        setNotice({ kind: "info", hi: r.textHi, en: r.textEn });
        speak(r.textHi);
        await refresh();
        break;
      case "BLOCKED":
        setNotice({ kind: "blocked", hi: r.messageHi, en: r.messageEn, heard: r.heard });
        clear = false; // let the owner fix the words and resend
        await refresh();
        break;
      case "NO_ACTION":
        setNotice({ kind: "noise", hi: r.messageHi, en: r.messageEn, heard: r.heard });
        clear = false;
        break;
    }
    if (clear) setText("");
    setBusy(false);
  }

  async function edit() {
    if (!pending) return;
    const original = pending.transcript.split(" → ")[0];
    await cancel(pending.id);
    setNotice(null);
    setText(original);
    box.current?.focus();
  }

  const toggle = (key: string) => {
    const next = new Set(skipped);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    setSelection({ cardKey, skipped: [...next] });
  };

  return (
    <div className="flex flex-col gap-4">
      <CommandBox
        id="command"
        label="बोलिए या लिखिए — Speak with Wispr Flow, or type"
        value={text}
        onChange={setText}
        onSubmit={submit}
        busy={busy}
        autoFocus
        rows={3}
        placeholder="e.g. Sharma ji ka order, Kolar wali site, 70 mm gitti 30 ton, kal subah tak"
        textareaRef={box}
      />

      {notice && <NoticeView notice={notice} onClose={() => setNotice(null)} />}

      {clarification && pending && <ClarificationView clarification={clarification} onAnswer={submit} busy={busy} />}
      {card && pending && (
        <ConfirmationView
          card={card}
          skipped={skipped}
          onToggle={toggle}
          onConfirm={() => confirm(pending.id)}
          onEdit={edit}
          onCancel={() => cancel(pending.id)}
          confirming={confirming}
        />
      )}

      <div className="flex flex-col gap-2">
        <p className="text-sm font-semibold text-stone-600">Try these · ये आज़माइए (tap to fill the box)</p>
        <div className="flex flex-wrap gap-2">
          {EXAMPLES.map((e, i) => (
            <button
              key={e}
              type="button"
              onClick={() => {
                setText(e);
                box.current?.focus();
              }}
              className="min-h-11 rounded-full border border-emerald-700 bg-emerald-50 px-4 text-left text-emerald-900"
            >
              <span className="mr-1 font-bold">{i + 1}.</span>
              {e}
            </button>
          ))}
        </div>
      </div>

      <WisprHelp />

      <section aria-labelledby="alerts-h" className="rounded-xl border border-stone-300 bg-white p-4">
        <h2 id="alerts-h" className="text-lg font-bold">
          अलर्ट · Alerts
        </h2>
        {!data ? (
          <p className="text-stone-500">Loading…</p>
        ) : data.alerts.length === 0 ? (
          <p className="text-stone-500">No alerts yet · अभी कोई अलर्ट नहीं</p>
        ) : (
          <ul className="mt-2 divide-y divide-stone-200">
            {data.alerts.map((a) => (
              <li key={a.id} className="flex flex-col gap-1 py-2 sm:flex-row sm:items-baseline sm:gap-3">
                <span className="shrink-0 text-sm text-stone-500">{fmtDateTime(a.createdAt)}</span>
                <span className="flex-1">{a.text}</span>
                {a.tripId && (
                  <Link href={`/track?trip=${a.tripId}`} className="shrink-0 text-sm text-emerald-800 underline">
                    View trip
                  </Link>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function NoticeView({ notice, onClose }: { notice: Notice; onClose: () => void }) {
  const style = {
    info: "border-sky-300 bg-sky-50",
    done: "border-emerald-400 bg-emerald-50",
    blocked: "border-red-300 bg-red-50",
    noise: "border-amber-400 bg-amber-50",
  }[notice.kind];
  return (
    <div role="status" aria-live="polite" className={`flex items-start gap-3 rounded-2xl border-2 p-4 ${style}`}>
      <div className="flex-1">
        <p className="text-xl font-bold">{notice.hi}</p>
        <p className="text-stone-700">{notice.en}</p>
        {notice.kind === "done" && <p className="text-sm text-stone-600">{notice.sent} message(s) sent · मैसेज भेजे गए</p>}
        {"heard" in notice && notice.heard !== undefined && (
          <p className="mt-1 text-sm text-stone-600">
            सुना गया · Heard: <q>{notice.heard || "(nothing)"}</q>
          </p>
        )}
      </div>
      {notice.kind === "info" && (
        <button type="button" onClick={() => speak(notice.hi)} className="min-h-11 rounded-lg border border-stone-400 px-3" aria-label="Speak again">
          🔊
        </button>
      )}
      <button type="button" onClick={onClose} className="min-h-11 rounded-lg px-3 text-stone-600" aria-label="Dismiss">
        ✕
      </button>
    </div>
  );
}
