"use client";

import { useState } from "react";
import { postJson } from "@/lib/client/api";
import { usePollingState } from "@/lib/client/StateProvider";
import type { ResetResult } from "@/lib/types";

/** Capabilities (CLAUDE.md section 10) + Reset demo with an inline confirm step. */
export function StatusBar() {
  const { data, offline, refresh } = usePollingState();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const caps = data?.capabilities;

  async function reset() {
    setBusy(true);
    await postJson<ResetResult>("/api/demo/reset");
    await refresh(true);
    setBusy(false);
    setConfirming(false);
  }

  const chip = "rounded-full bg-stone-200 px-3 py-1 text-sm text-stone-800";
  return (
    <div className="flex flex-wrap items-center gap-2 py-2" aria-label="Status">
      <span className={chip}>Voice: Wispr Flow app / browser</span>
      <span className={chip}>Parser: {caps ? (caps.parser === "AI_AND_RULES" ? "AI + rules" : "offline rules") : "…"}</span>
      <span className={chip}>Voice output: browser</span>
      {offline && (
        <span role="status" className="rounded-full bg-red-100 px-3 py-1 text-sm text-red-800">
          Server not reachable — retrying · सर्वर से संपर्क नहीं
        </span>
      )}
      <span className="ml-auto flex items-center gap-2">
        {confirming ? (
          <>
            <span className="text-sm">Reset all demo data? · सब मिटा दें?</span>
            <button type="button" onClick={reset} disabled={busy} className="min-h-11 rounded-lg bg-red-700 px-3 font-semibold text-white disabled:opacity-50">
              {busy ? "Resetting…" : "Yes, reset"}
            </button>
            <button type="button" onClick={() => setConfirming(false)} disabled={busy} className="min-h-11 rounded-lg border border-stone-400 px-3">
              No
            </button>
          </>
        ) : (
          <button type="button" onClick={() => setConfirming(true)} className="min-h-11 rounded-lg border border-stone-400 px-3 text-sm">
            Reset demo
          </button>
        )}
      </span>
    </div>
  );
}
