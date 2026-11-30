/**
 * Language helpers usable on the server and the client (no React here, so app/layout.tsx can
 * import them; lib/i18n/index.tsx is a client module).
 */
import { DEFAULT_LANG, LANGS, type Lang } from "../types";

export const LANG_COOKIE = "gkh_lang";

/** BCP 47 tag for <html lang>: Hinglish is Hindi written in Latin script. */
export const htmlLang = (lang: Lang): string => (lang === "hi" ? "hi" : lang === "en" ? "en-IN" : "hi-Latn");

export const parseLang = (v: string | undefined | null): Lang => ((LANGS as readonly string[]).includes(v ?? "") ? (v as Lang) : DEFAULT_LANG);

/** Picks the text for `lang` from server fields; Hinglish falls back to English when missing. */
export function pick(lang: Lang, hi: string, en: string, hinglish?: string | null): string {
  if (lang === "hi") return hi;
  if (lang === "en") return en;
  return hinglish ?? en;
}
