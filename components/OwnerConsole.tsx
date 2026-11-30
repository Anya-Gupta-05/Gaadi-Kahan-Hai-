"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { postJson } from "@/lib/client/api";
import { fmtDateTime } from "@/lib/client/format";
import { usePollingState } from "@/lib/client/StateProvider";
import { speak } from "@/lib/client/tts";
import { useLang } from "@/lib/i18n";
import type { CancelResult, CommandResult, ExecutionResult, LocalizedText, PendingCommand, TripView } from "@/lib/types";
import { CommandBox } from "./CommandBox";
import { ClarificationView, ConfirmationView } from "./PendingArea";
import { NextStepHint, nextStep, StepStrip } from "./StepGuide";
import { Icon } from "./ui/Icon";
import { Plate } from "./ui/Plate";
import { StageBadge, StepBars } from "./ui/Stage";
import { WisprHelp } from "./WisprHelp";

/** Result banner. Text is kept in every language so a language switch updates it too. */
type Notice =
  | { kind: "info"; text: LocalizedText }
  | { kind: "done"; text: LocalizedText; sent: number }
  | { kind: "blocked"; text: LocalizedText; heard?: string }
  | { kind: "noise"; text: LocalizedText; heard: string };

const L = (hi: string, en: string, hinglish?: string | null): LocalizedText => ({ hi, en, hinglish: hinglish ?? en });

export function OwnerConsole() {
  const { data, refresh } = usePollingState();
  const { t, lang } = useLang();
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
  const next = nextStep(data?.trips ?? []);

  /** Spoken in the UI language: Hindi voice for Hinglish and Hindi (Roman Hindi sounds wrong in a Hindi voice). */
  const say = (hi: string, en: string) => speak(lang === "en" ? en : hi);

  async function settle(nextPending: PendingCommand | null | undefined) {
    setOptimistic(nextPending);
    await refresh();
    setOptimistic(undefined);
  }

  async function confirm(pendingId: string) {
    setConfirming(true);
    const res = await postJson<ExecutionResult>(`/api/command/${pendingId}/confirm`, { skipMessages: [...skipped] });
    if (res.ok) setNotice({ kind: "done", text: L(res.data.noticeHi, res.data.noticeEn, res.data.noticeHinglish), sent: res.data.messages.length });
    else setNotice({ kind: "blocked", text: L(res.error.messageHi ?? res.error.message, res.error.message, res.error.messageHinglish) });
    await settle(res.ok ? null : undefined);
    setConfirming(false);
  }

  async function cancel(pendingId: string) {
    const res = await postJson<CancelResult>(`/api/command/${pendingId}/cancel`);
    if (res.ok) setNotice({ kind: "info", text: L("कमांड रद्द कर दी", "Command cancelled", "Command radd kar di") });
    await settle(res.ok ? null : undefined);
  }

  async function submit(input: string) {
    setBusy(true);
    setNotice(null);
    const res = await postJson<CommandResult>("/api/command", { text: input, source: "OWNER" });
    if (!res.ok) {
      setNotice({ kind: "blocked", text: L(res.error.messageHi ?? res.error.message, res.error.message, res.error.messageHinglish) });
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
        say(r.clarification.questionHi, r.clarification.questionEn);
        await settle(r.pending);
        break;
      case "CONFIRM_PENDING":
        await confirm(r.pendingId);
        break;
      case "CANCEL_PENDING":
        await cancel(r.pendingId);
        break;
      case "INFO":
        setNotice({ kind: "info", text: L(r.textHi, r.textEn, r.textHinglish) });
        say(r.textHi, r.textEn);
        await refresh();
        break;
      case "BLOCKED":
        setNotice({ kind: "blocked", text: L(r.messageHi, r.messageEn, r.messageHinglish), heard: r.heard });
        clear = false; // let the owner fix the words and resend
        await refresh();
        break;
      case "NO_ACTION":
        setNotice({ kind: "noise", text: L(r.messageHi, r.messageEn, r.messageHinglish), heard: r.heard });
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
    const nextSet = new Set(skipped);
    if (nextSet.has(key)) nextSet.delete(key);
    else nextSet.add(key);
    setSelection({ cardKey, skipped: [...nextSet] });
  };

  const fill = (example: string) => {
    setText(example);
    box.current?.focus();
  };

  return (
    <div className="flex flex-col gap-4">
      <StepStrip current={next.step} />

      <div className="rounded-2xl border border-line border-t-4 border-t-road bg-card p-4 shadow-sm sm:p-5">
        <CommandBox
          id="command"
          label={t("cmd.label")}
          hint={t("cmd.labelHint")}
          value={text}
          onChange={setText}
          onSubmit={submit}
          busy={busy}
          autoFocus
          catchStrayPaste
          rows={3}
          placeholder={t("cmd.placeholder")}
          textareaRef={box}
        />
      </div>

      {notice && <NoticeView notice={notice} onClose={() => setNotice(null)} onSpeak={() => say(notice.text.hi, notice.text.en)} />}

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

      {!pending && <NextStepHint next={next} onUse={fill} />}

      <ActiveTrips trips={data?.trips ?? null} />
      <WisprHelp />
    </div>
  );
}

function NoticeView({ notice: n, onClose, onSpeak }: { notice: Notice; onClose: () => void; onSpeak: () => void }) {
  const { t, pick } = useLang();
  const style = {
    info: "border-plate-blue bg-[#eef3fb]",
    done: "border-road bg-road-tint",
    blocked: "border-danger bg-danger-tint",
    noise: "border-truck bg-truck-tint",
  }[n.kind];
  const icon = n.kind === "done" ? "check" : n.kind === "info" ? "speaker" : "alert";
  // First line is the heading; further lines (a hint, the help examples) are listed under it.
  const [head, ...more] = pick(n.text.hi, n.text.en, n.text.hinglish).split("\n");
  return (
    <div role="status" aria-live="polite" className={`flex items-start gap-3 rounded-2xl border-2 p-4 ${style}`}>
      <Icon name={icon} className="mt-1 h-6 w-6 shrink-0" />
      <div className="min-w-0 flex-1">
        <p className="font-display text-xl leading-snug font-bold">{head}</p>
        {more.length > 0 && (
          <ul className="mt-1.5 flex flex-col gap-1">
            {more.map((line) => (
              <li key={line} className="text-base leading-snug">
                {line}
              </li>
            ))}
          </ul>
        )}
        {n.kind === "done" && <p className="text-muted">{t("notice.sent", { n: n.sent })}</p>}
        {"heard" in n && n.heard !== undefined && (
          <p className="mt-1 text-sm text-muted">
            {t("notice.heard")}: <q>{n.heard || t("notice.nothing")}</q>
          </p>
        )}
      </div>
      {n.kind === "info" && (
        <button type="button" onClick={onSpeak} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-card" aria-label={t("common.speakAgain")}>
          <Icon name="speaker" />
        </button>
      )}
      <button type="button" onClick={onClose} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full hover:bg-card" aria-label={t("common.dismiss")}>
        <Icon name="close" />
      </button>
    </div>
  );
}

/** Trucks still moving, newest first, each with its plate, party → site and how far it has come. */
function ActiveTrips({ trips }: { trips: TripView[] | null }) {
  const { t, lang } = useLang();
  const active = (trips ?? []).filter((x) => x.stage !== "DELIVERED" && x.stage !== "CANCELLED").sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return (
    <section aria-labelledby="trips-h" className="overflow-hidden rounded-2xl border border-line bg-card shadow-sm">
      <div className="flex items-center gap-2 border-b border-line bg-slate-tint px-4 py-3">
        <h2 id="trips-h" className="font-display text-xl font-bold">
          {t("trips.title")}
        </h2>
        {active.length > 0 && <span className="rounded-full bg-slate px-2 text-sm font-semibold text-white">{active.length}</span>}
        <Link href="/track" className="ml-auto text-sm font-semibold text-road hover:underline">
          {t("trips.all")}
        </Link>
      </div>
      {!trips ? (
        <p className="px-4 py-3 text-muted">{t("common.loading")}</p>
      ) : active.length === 0 ? (
        <p className="px-4 py-4 text-muted">{t("trips.empty")}</p>
      ) : (
        <ul className="divide-y divide-line">
          {active.slice(0, 6).map((x) => (
            <li key={x.id}>
              <Link href={`/track?trip=${x.id}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 hover:bg-surface">
                <Plate display={x.truckDisplay} size="sm" />
                <span className="min-w-0 flex-1 truncate">
                  {lang === "hi" ? `${x.customerNameHi} → ${x.siteNameHi}` : `${x.customerName} → ${x.siteName}`}
                </span>
                <StepBars stage={x.stage} />
                <StageBadge stage={x.stage} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Owner alerts (weight mismatch, dispatch blocked, delivered…) in the UI language. */
export function AlertsPanel() {
  const { data } = usePollingState();
  const { t, pick } = useLang();
  const alerts = data?.alerts ?? [];
  return (
    <section aria-labelledby="alerts-h" className={`overflow-hidden rounded-2xl border bg-card shadow-sm ${alerts.length ? "border-truck" : "border-line"}`}>
      <div className={`flex items-center gap-2 px-4 py-3 ${alerts.length ? "bg-truck-tint" : ""}`}>
        <Icon name="alert" className={`h-5 w-5 ${alerts.length ? "text-truck-ink" : "text-faint"}`} />
        <h2 id="alerts-h" className="font-display text-lg font-bold">
          {t("alerts.title")}
        </h2>
        {alerts.length > 0 && <span className="rounded-full bg-truck px-2 text-sm font-bold text-ink">{alerts.length}</span>}
        {alerts.length === 0 && <span className="ml-auto text-sm text-muted">{t("alerts.empty")}</span>}
      </div>
      {alerts.length > 0 && (
        <ul className="max-h-64 divide-y divide-line overflow-y-auto border-t border-line">
          {alerts.map((a) => (
            <li key={a.id} className="flex flex-col gap-0.5 px-4 py-2.5">
              <span className="text-xs text-faint">{fmtDateTime(a.createdAt)}</span>
              <span>{pick(a.text, a.textEn ?? a.text, a.textHinglish ?? a.textEn)}</span>
              {a.tripId && (
                <Link href={`/track?trip=${a.tripId}`} className="text-sm font-semibold text-road hover:underline">
                  {t("alerts.viewTrip")}
                </Link>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
