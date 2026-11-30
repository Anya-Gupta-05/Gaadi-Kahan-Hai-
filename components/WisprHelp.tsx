"use client";

import { useState } from "react";
import { useLang } from "@/lib/i18n";
import type { StringKey } from "@/lib/i18n/strings";
import { Icon } from "./ui/Icon";

const STEPS: StringKey[] = ["wispr.s1", "wispr.s2", "wispr.s3", "wispr.s4"];

/** "Speak with Wispr Flow" help (CLAUDE.md section 9.1) and the Dictionary words button. */
export function WisprHelp() {
  const { t } = useLang();
  return (
    <details className="group rounded-2xl border border-line bg-card">
      <summary className="flex min-h-14 cursor-pointer items-center gap-3 px-4 font-semibold">
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-road-tint text-road-dark">
          <Icon name="mic" className="h-4 w-4" />
        </span>
        {t("wispr.title")}
        <Icon name="chevron" className="ml-auto h-5 w-5 text-muted transition-transform group-open:rotate-90" />
      </summary>
      <div className="border-t border-line px-4 pt-3 pb-4">
        <ol className="space-y-2">
          {STEPS.map((k, i) => (
            <li key={k} className="flex gap-3">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-surface text-sm font-bold">{i + 1}</span>
              <span>
                {i === 0 ? (
                  <>
                    {t(k).split("wisprflow.ai")[0]}
                    <a href="https://wisprflow.ai" target="_blank" rel="noreferrer" className="font-semibold text-road underline">
                      wisprflow.ai
                    </a>
                    {t(k).split("wisprflow.ai")[1]}
                  </>
                ) : (
                  t(k)
                )}
              </span>
            </li>
          ))}
        </ol>
        <CopyWords />
      </div>
    </details>
  );
}

function CopyWords() {
  const { t } = useLang();
  const [status, setStatus] = useState<string | null>(null);
  const [fallback, setFallback] = useState<string | null>(null);

  async function copy() {
    setStatus(t("common.loading"));
    let text: string;
    try {
      const res = await fetch("/api/dictionary-words", { cache: "no-store" });
      text = (await res.text()).trim();
    } catch {
      setStatus(t("wispr.copyFail"));
      return;
    }
    const n = text.split("\n").filter(Boolean).length;
    try {
      if (!navigator.clipboard) throw new Error("no clipboard");
      await navigator.clipboard.writeText(text);
      setFallback(null);
      setStatus(t("wispr.copied", { n }));
    } catch {
      setFallback(text);
      setStatus(t("wispr.copyManual", { n }));
    }
  }

  return (
    <div className="mt-4 flex flex-col gap-2">
      <button type="button" onClick={copy} className="min-h-11 self-start rounded-xl border-2 border-road px-4 font-semibold text-road-dark hover:bg-road-tint">
        {t("wispr.copy")}
      </button>
      {status && (
        <p role="status" className="text-sm text-muted">
          {status}
        </p>
      )}
      {fallback && (
        <textarea readOnly value={fallback} rows={8} onFocus={(e) => e.currentTarget.select()} className="w-full rounded-lg border border-line p-2 font-mono text-sm" />
      )}
    </div>
  );
}
