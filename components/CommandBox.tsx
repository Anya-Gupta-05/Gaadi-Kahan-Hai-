"use client";

import { useEffect, useRef, type ReactNode, type Ref } from "react";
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
  /** Chat reply style: the label is visually hidden and the button sits beside the box. */
  compact?: boolean;
  /**
   * Text pasted while no text field is selected goes into this box. When Wispr Flow has no field to
   * type into, it keeps the words (usually on the clipboard); Cmd+V anywhere on the page then lands here.
   */
  catchStrayPaste?: boolean;
};

const isEditable = (el: Element | null) =>
  !!el && (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement || (el as HTMLElement).isContentEditable);

/**
 * The text box that the Wispr Flow app (or the keyboard) types into. Speaking is done with the Wispr
 * Flow app only — the browser mic button is switched off for now (lib/client/useSpeechRecognition.ts
 * is kept for later) — so the box says how to speak with Flow. Enter submits, Shift+Enter adds a new
 * line; IME composition (Hindi keyboards) is respected.
 */
export function CommandBox({ id, label, hint, value, onChange, onSubmit, busy, autoFocus, rows = 3, placeholder, textareaRef, compact = false, catchStrayPaste = false }: Props) {
  const { t } = useLang();
  const latest = useRef({ value, onChange });
  useEffect(() => {
    latest.current = { value, onChange };
  });
  useEffect(() => {
    if (!catchStrayPaste) return;
    const onPaste = (e: ClipboardEvent) => {
      if (isEditable(document.activeElement)) return; // a real field is selected: normal paste
      const text = e.clipboardData?.getData("text/plain")?.trim();
      if (!text) return;
      e.preventDefault();
      const { value: v, onChange: set } = latest.current;
      set(v.trim() ? `${v.trim()} ${text}` : text);
      (document.getElementById(id) as HTMLTextAreaElement | null)?.focus();
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, [catchStrayPaste, id]);

  const submit = () => {
    const text = value.trim();
    if (!text || busy) return;
    onSubmit(text);
  };

  const box = (
    <textarea
      id={id}
      ref={textareaRef}
      value={value}
      rows={rows}
      autoFocus={autoFocus}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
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
      aria-describedby={`${id}-wispr`}
      className={
        compact
          ? "min-h-12 w-full flex-1 resize-none rounded-2xl border border-line bg-surface px-4 py-2.5 text-lg focus:border-road focus:bg-white focus:outline-none"
          : "w-full resize-y rounded-2xl border-2 border-line bg-white p-4 text-xl leading-relaxed focus:border-road focus:outline-none"
      }
    />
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
      {compact ? (
        <>
          <div className="flex items-end gap-2">
            {box}
            {send}
          </div>
          <p id={`${id}-wispr`} className="flex items-center gap-1.5 px-1 text-xs text-muted">
            <Icon name="mic" className="h-3.5 w-3.5 shrink-0 text-road" />
            {t("cmd.wisprShort")}
          </p>
        </>
      ) : (
        <>
          {box}
          <div className="flex flex-wrap items-center gap-2">
            {send}
            <span className="hidden text-sm text-faint sm:inline">{t("cmd.keys")}</span>
          </div>
          <div id={`${id}-wispr`} className="flex items-start gap-3 rounded-xl border border-road/30 bg-road-tint px-3 py-2.5 text-road-dark">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-road text-white">
              <Icon name="mic" className="h-4 w-4" />
            </span>
            <div className="flex min-w-0 flex-col gap-0.5 text-sm">
              <p className="font-bold">{t("cmd.wisprTitle")}</p>
              <p>{t("cmd.wisprSteps")}</p>
              <p className="text-road-dark/80">{t("cmd.wisprPaste")}</p>
              <p className="text-road-dark/80">
                {t("cmd.wisprGet")}{" "}
                <a href="https://wisprflow.ai" target="_blank" rel="noreferrer" className="font-semibold underline underline-offset-2">
                  wisprflow.ai
                </a>
              </p>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
