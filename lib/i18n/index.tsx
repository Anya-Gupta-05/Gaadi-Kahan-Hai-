/**
 * UI language: Hinglish (default), हिंदी or English, chosen with the switch in the header.
 *
 * The choice is kept in the `gkh_lang` cookie so the server renders the right language on the
 * next page load (no flash of the wrong language), and in React state so a switch updates every
 * screen at once. Only owner-facing text changes; messages sent to contacts keep their language.
 */
"use client";

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import type { Lang, LocalizedText } from "../types";
import { htmlLang, LANG_COOKIE, pick } from "./shared";
import { STRINGS, type StringKey } from "./strings";

const INDEX: Record<Lang, 0 | 1 | 2> = { hinglish: 0, hi: 1, en: 2 };

export type Vars = Record<string, string | number>;

const fill = (s: string, vars?: Vars) => (vars ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : s);

type LangValue = {
  lang: Lang;
  setLang: (lang: Lang) => void;
  /** A UI label from lib/i18n/strings.ts. */
  t: (key: StringKey, vars?: Vars) => string;
  /** Server text given as separate fields (…Hi, …En, …Hinglish). */
  pick: (hi: string, en: string, hinglish?: string | null) => string;
  /** Server text given as one LocalizedText object. */
  tr: (text: LocalizedText) => string;
};

const LangContext = createContext<LangValue | null>(null);

export function LangProvider({ initial, children }: { initial: Lang; children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(initial);

  const setLang = useCallback((next: Lang) => {
    setLangState(next);
    try {
      document.cookie = `${LANG_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
      document.documentElement.lang = htmlLang(next);
    } catch {
      // Cookies blocked: the choice still applies until the page is reloaded.
    }
  }, []);

  const value = useMemo<LangValue>(
    () => ({
      lang,
      setLang,
      t: (key, vars) => fill(STRINGS[key][INDEX[lang]], vars),
      pick: (hi, en, hinglish) => pick(lang, hi, en, hinglish),
      tr: (text) => text[lang],
    }),
    [lang, setLang],
  );
  return <LangContext.Provider value={value}>{children}</LangContext.Provider>;
}

export function useLang(): LangValue {
  const ctx = useContext(LangContext);
  if (!ctx) throw new Error("useLang must be used inside <LangProvider>");
  return ctx;
}
