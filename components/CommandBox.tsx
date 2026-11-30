"use client";

import type { ReactNode, Ref } from "react";
import { useIsClient } from "@/lib/client/hooks";
import { useSpeechRecognition } from "@/lib/client/useSpeechRecognition";
import { useLang } from "@/lib/i18n";
import { Icon } from "./ui/Icon";

type Props = {
  id: string;
  label: string;
  /** Optional second line under the label. */
  hint?: ReactNode;
  value: string;
  onChange: (text: string) => void;
  /** Called on Enter or the Send button — never on input (Wispr Flow may type in chunks). */
  onSubmit: (text: string) => void;
  busy?: boolean;
  autoFocus?: boolean;
  rows?: number;
  placeholder?: string;
  textareaRef?: Ref<HTMLTextAreaElement>;
  /** Chat reply style: the label is visually hidden and the buttons sit beside the box. */
  compact?: boolean;
};

/**
 * The text box that Wispr Flow (or the keyboard) types into, plus the browser mic (Path B).
 * Enter submits, Shift+Enter adds a new line; IME composition (Hindi keyboards) is respected.
 */
export function CommandBox({ id, label, hint, value, onChange, onSubmit, busy, autoFocus, rows = 3, placeholder, textareaRef, compact = false }: Props) {
  const isClient = useIsClient();
  const speech = useSpeechRecognition("hi-IN");
  const { t, tr } = useLang();

  const submit = () => {
    const text = value.trim();
    if (!text || busy) return;
    speech.clearLowConfidence();
    onSubmit(text);
  };

  const toggleMic = () => {
    if (speech.listening) speech.stop();
    else speech.start(value, onChange);
  };

  const box = (
    <textarea
      id={id}
      ref={textareaRef}
      value={value}
      rows={rows}
      autoFocus={autoFocus}
      placeholder={placeholder}
      onChange={(e) => {
        onChange(e.target.value);
        if (speech.lowConfidence) speech.clearLowConfidence();
      }}
      onBlur={(e) => {
        // Dictation tools sometimes put text in without an input event; take what is in the box.
        if (e.currentTarget.value !== value) onChange(e.currentTarget.value);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
          e.preventDefault();
          submit();
        }
      }}
      className={
        compact
          ? "min-h-12 w-full flex-1 resize-none rounded-2xl border border-line bg-surface px-4 py-2.5 text-lg focus:border-road focus:bg-white focus:outline-none"
          : "w-full resize-y rounded-2xl border-2 border-line bg-white p-4 text-xl leading-relaxed focus:border-road focus:outline-none"
      }
    />
  );

  const mic = isClient && speech.supported && (
    <button
      type="button"
      onClick={toggleMic}
      aria-pressed={speech.listening}
      aria-label={speech.listening ? t("cmd.listening") : t("cmd.mic")}
      className={`flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-2xl font-semibold ${compact ? "w-12" : "px-4"} ${
        speech.listening ? "animate-pulse bg-danger text-white" : "border-2 border-line bg-white text-ink hover:border-road"
      }`}
    >
      <Icon name="mic" className="h-5 w-5" />
      {!compact && <span>{speech.listening ? t("cmd.listening") : t("cmd.mic")}</span>}
    </button>
  );

  const send = (
    <button
      type="button"
      onClick={submit}
      disabled={busy || !value.trim()}
      aria-label={t("cmd.send")}
      className={`flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-2xl bg-road font-bold text-white hover:bg-road-dark disabled:opacity-40 ${compact ? "w-12" : "px-6 text-lg"}`}
    >
      {busy ? "…" : <Icon name="send" className="h-5 w-5" />}
      {!compact && !busy && <span>{t("cmd.send")}</span>}
    </button>
  );

  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className={compact ? "sr-only" : "flex flex-col"}>
        <span className="font-display text-xl font-bold">{label}</span>
        {hint && <span className="text-sm text-muted">{hint}</span>}
      </label>
      {speech.lowConfidence && (
        <p role="status" className="rounded-xl bg-truck-tint px-3 py-2 text-truck-ink">
          {t("cmd.lowConfidence")}
        </p>
      )}
      {compact ? (
        <div className="flex items-end gap-2">
          {box}
          {mic}
          {send}
        </div>
      ) : (
        <>
          {box}
          <div className="flex flex-wrap items-center gap-2">
            {send}
            {mic}
            <span className="hidden text-sm text-faint sm:inline">{t("cmd.keys")}</span>
          </div>
        </>
      )}
      {isClient && !speech.supported && !compact && <p className="text-sm text-muted">{t("cmd.noMic")}</p>}
      {speech.error && (
        <p role="alert" className="flex items-start gap-2 rounded-xl bg-danger-tint px-3 py-2 text-danger">
          <span className="flex-1">{tr(speech.error)}</span>
          {speech.canDownload && (
            <button type="button" onClick={speech.download} disabled={speech.downloading} className="font-semibold underline disabled:opacity-50">
              {speech.downloading ? t("cmd.downloading") : t("cmd.downloadOffline")}
            </button>
          )}
          <button type="button" onClick={speech.clearError} className="font-semibold underline">
            {t("cmd.ok")}
          </button>
        </p>
      )}
    </div>
  );
}
