"use client";

import { useState } from "react";
import { postJson } from "@/lib/client/api";
import { usePollingState } from "@/lib/client/StateProvider";
import { useLang } from "@/lib/i18n";
import { LANGS, type Lang, type ResetResult } from "@/lib/types";
import { Icon } from "./ui/Icon";

const LANG_NAMES: Record<Lang, { full: string; short: string }> = {
  hinglish: { full: "Hinglish", short: "Hin" },
  hi: { full: "हिंदी", short: "हिं" },
  en: { full: "English", short: "En" },
};

/** Hinglish | हिंदी | English — works like a theme picker; every screen switches at once. */
export function LangSwitch() {
  const { lang, setLang, t } = useLang();
  return (
    <div role="radiogroup" aria-label={t("lang.label")} className="flex rounded-full border border-white/20 bg-white/10 p-0.5">
      {LANGS.map((l) => (
        <button
          key={l}
          type="button"
          role="radio"
          aria-checked={lang === l}
          lang={l === "hi" ? "hi" : "en"}
          onClick={() => setLang(l)}
          className={`min-h-9 rounded-full px-2.5 text-sm font-semibold sm:px-3 ${lang === l ? "bg-white text-slate" : "text-white/80 hover:text-white"}`}
        >
          <span className="sm:hidden">{LANG_NAMES[l].short}</span>
          <span className="hidden sm:inline">{LANG_NAMES[l].full}</span>
        </button>
      ))}
    </div>
  );
}

/**
 * Settings (gear): how the app works without keys (CLAUDE.md section 10) and Reset demo with a
 * confirm step. Kept out of the way: the owner never needs it during a trip.
 */
export function SettingsMenu() {
  const { data, refresh } = usePollingState();
  const { t } = useLang();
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

  return (
    <>
      <button
        type="button"
        popoverTarget="settings-pop"
        aria-label={t("settings.open")}
        className="flex h-11 w-11 items-center justify-center rounded-full text-white/80 hover:bg-white/10 hover:text-white"
      >
        <Icon name="gear" className="h-6 w-6" />
      </button>
      <div
        id="settings-pop"
        popover="auto"
        onToggle={(e) => {
          if (e.newState === "closed") setConfirming(false);
        }}
        className="fixed top-16 right-3 left-auto m-0 w-[min(22rem,calc(100vw-1.5rem))] rounded-2xl border border-line bg-card p-4 text-ink shadow-xl [inset-block-end:auto]"
      >
        <p className="font-semibold">{t("settings.system")}</p>
        <ul className="mt-2 space-y-1 text-muted">
          <li>{t("settings.voiceIn")}</li>
          <li>{caps?.parser === "AI_AND_RULES" ? t("settings.parserAi") : t("settings.parserRules")}</li>
          <li>{t("settings.voiceOut")}</li>
          <li className="flex items-center gap-1 text-road-dark">
            <Icon name="check" className="h-4 w-4" />
            {t("settings.noKeys")}
          </li>
        </ul>
        <div className="mt-4 border-t border-line pt-3">
          {confirming ? (
            <div className="flex flex-col gap-2">
              <p className="font-semibold">{t("settings.resetAsk")}</p>
              <div className="flex gap-2">
                <button type="button" onClick={reset} disabled={busy} className="min-h-11 flex-1 rounded-xl bg-danger px-3 font-semibold text-white disabled:opacity-50">
                  {busy ? t("settings.resetting") : t("settings.resetYes")}
                </button>
                <button type="button" onClick={() => setConfirming(false)} disabled={busy} className="min-h-11 rounded-xl border border-line px-4">
                  {t("common.no")}
                </button>
              </div>
            </div>
          ) : (
            <button type="button" onClick={() => setConfirming(true)} className="min-h-11 w-full rounded-xl border border-line px-3 text-left font-semibold">
              {t("settings.reset")}
            </button>
          )}
        </div>
      </div>
    </>
  );
}

/** Shown only when the server cannot be reached; polling retries on its own. */
export function OfflineBanner() {
  const { offline } = usePollingState();
  const { t } = useLang();
  if (!offline) return null;
  return (
    <p role="status" className="bg-danger px-4 py-1.5 text-center text-sm font-semibold text-white">
      {t("common.offline")}
    </p>
  );
}
