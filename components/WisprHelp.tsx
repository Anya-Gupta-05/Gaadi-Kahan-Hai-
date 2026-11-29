"use client";

import { useState } from "react";

/** "Speak with Wispr Flow" help (CLAUDE.md section 9.1) and the Dictionary words button. */
export function WisprHelp() {
  return (
    <details className="rounded-xl border border-stone-300 bg-white p-4 [&_summary]:cursor-pointer">
      <summary className="min-h-11 text-lg font-semibold">🎙️ Speak with Wispr Flow · Wispr Flow से बोलिए</summary>
      <ol className="mt-3 list-decimal space-y-2 pl-6">
        <li>
          Install Wispr Flow from{" "}
          <a href="https://wisprflow.ai" target="_blank" rel="noreferrer" className="text-emerald-800 underline">
            wisprflow.ai
          </a>{" "}
          (Mac, Windows, iPhone, Android).
        </li>
        <li>
          In Flow&apos;s language settings, <strong>select Hinglish</strong> for mixed Hindi-English in Roman letters (Flow does not
          auto-detect Hinglish; choosing Hindi + English does not give Roman Hindi), or <strong>Hindi</strong> for Devanagari. Both work
          with this app.
        </li>
        <li>
          Click or tap in the command box, start Flow (desktop: its shortcut; Android: the floating bubble; iPhone: the Flow keyboard),
          speak, then press <kbd className="rounded border px-1">Enter</kbd>.
        </li>
        <li>Optional, desktop: add our names to Flow&apos;s personal Dictionary for better accuracy — use the button below.</li>
      </ol>
      <CopyWords />
    </details>
  );
}

function CopyWords() {
  const [status, setStatus] = useState<string | null>(null);
  const [fallback, setFallback] = useState<string | null>(null);

  async function copy() {
    setStatus("Loading…");
    let text: string;
    try {
      const res = await fetch("/api/dictionary-words", { cache: "no-store" });
      text = (await res.text()).trim();
    } catch {
      setStatus("Could not load the words — is the server running?");
      return;
    }
    const n = text.split("\n").filter(Boolean).length;
    try {
      if (!navigator.clipboard) throw new Error("no clipboard");
      await navigator.clipboard.writeText(text);
      setFallback(null);
      setStatus(`Copied ${n} words · ${n} शब्द कॉपी हुए`);
    } catch {
      setFallback(text);
      setStatus(`Clipboard not available — select the ${n} words below and copy them.`);
    }
  }

  return (
    <div className="mt-4 flex flex-col gap-2">
      <button type="button" onClick={copy} className="min-h-11 self-start rounded-lg border-2 border-emerald-700 px-4 font-semibold text-emerald-800">
        Copy words for Wispr Flow Dictionary
      </button>
      {status && (
        <p role="status" className="text-sm text-stone-700">
          {status}
        </p>
      )}
      {fallback && (
        <textarea readOnly value={fallback} rows={8} onFocus={(e) => e.currentTarget.select()} className="w-full rounded-lg border border-stone-300 p-2 font-mono text-sm" />
      )}
    </div>
  );
}
