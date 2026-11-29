"use client";

import type { Ref } from "react";
import { useIsClient } from "@/lib/client/hooks";
import { useSpeechRecognition } from "@/lib/client/useSpeechRecognition";

type Props = {
  id: string;
  label: string;
  value: string;
  onChange: (text: string) => void;
  /** Called on Enter or the Send button — never on input (Wispr Flow may type in chunks). */
  onSubmit: (text: string) => void;
  busy?: boolean;
  autoFocus?: boolean;
  rows?: number;
  placeholder?: string;
  textareaRef?: Ref<HTMLTextAreaElement>;
};

/**
 * The text box that Wispr Flow (or the keyboard) types into, plus the browser mic (Path B).
 * Enter submits, Shift+Enter adds a new line; IME composition (Hindi keyboards) is respected.
 */
export function CommandBox({ id, label, value, onChange, onSubmit, busy, autoFocus, rows = 3, placeholder, textareaRef }: Props) {
  const isClient = useIsClient();
  const speech = useSpeechRecognition("hi-IN");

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

  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="font-semibold">
        {label}
      </label>
      {speech.lowConfidence && (
        <p role="status" className="rounded-lg bg-amber-100 px-3 py-2 text-amber-900">
          क्या आपने यह कहा? / Did you mean this? — check the text, then press Enter.
        </p>
      )}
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
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            submit();
          }
        }}
        className="w-full resize-y rounded-xl border-2 border-stone-300 bg-white p-3 text-xl leading-relaxed shadow-inner focus:border-emerald-600 focus:outline-none"
      />
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={submit}
          disabled={busy || !value.trim()}
          className="min-h-12 rounded-xl bg-emerald-700 px-5 text-lg font-semibold text-white disabled:opacity-40"
        >
          {busy ? "…" : "भेजें / Send"}
        </button>
        {isClient && speech.supported && (
          <button
            type="button"
            onClick={toggleMic}
            aria-pressed={speech.listening}
            className={`min-h-12 rounded-xl px-4 text-lg font-semibold ${speech.listening ? "animate-pulse bg-red-600 text-white" : "border-2 border-stone-400 bg-white"}`}
          >
            {speech.listening ? "■ सुन रहे हैं… Stop" : "🎤 Mic"}
          </button>
        )}
        <span className="text-sm text-stone-500">Enter = send · Shift+Enter = new line</span>
      </div>
      {isClient && !speech.supported && (
        <p className="text-sm text-stone-600">Voice input here works in Chrome or Edge; or use the Wispr Flow app with the command box.</p>
      )}
      {speech.error && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-red-800">
          {speech.error.hi} {speech.error.en}{" "}
          <button type="button" onClick={speech.clearError} className="underline">
            OK
          </button>
        </p>
      )}
    </div>
  );
}
