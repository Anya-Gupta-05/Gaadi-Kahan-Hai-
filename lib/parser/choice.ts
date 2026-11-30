/**
 * Picks a choice (customer, weighbridge, route) from typed or dictated text on the Customers form:
 * Wispr Flow cannot type into a dropdown, so those fields are text boxes and this finds what was
 * meant — "Misrod" → Misrod Dharam Kanta, "शर्मा जी" → Sharma Constructions, "કોલાર" → Kolar Dharam Kanta.
 * Pure; runs in the browser.
 */
import { toCommonScript } from "./scripts";
import { toRoman } from "./translit";

export type Option = { value: string; label: string; aliases?: string[] };

const DEVANAGARI = /[ऀ-ॿ]/;
/** Words that say what kind of thing it is, not which one. */
const SKIP = new Set(["wala", "wali", "wale", "ka", "ki", "ke", "kanta", "kaanta", "dharam", "route", "rasta", "site", "ji", "se", "the", "to", "plant", "indore", "sample"]);
const words = (s: string) =>
  s
    .toLowerCase()
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter(Boolean);

/** The option the text means: an exact name or alias, else the unique best word match; null if none or a tie. */
export function matchOption(heardText: string, options: Option[]): string | null {
  // Gujarati, Tamil, Urdu … are read in Devanagari, then spelled in Roman like Hindi.
  const text = toCommonScript(heardText).text;
  const said = text.trim().toLowerCase();
  if (!said) return null;
  const real = options.filter((o) => o.value);
  const exact = real.find((o) => o.label.toLowerCase() === said || o.aliases?.some((a) => a.toLowerCase() === said));
  if (exact) return exact.value;
  const heard = [...new Set([...words(text), ...(DEVANAGARI.test(text) ? words(toRoman(text)) : [])])].filter((w) => w.length >= 2 && !SKIP.has(w));
  if (!heard.length) return null;
  const scored = real.map((o) => {
    // "Plant (Indore) to Bhopal, Kolar Road": only the part after "to" names the route.
    const own = [...words(o.label.split(/\bto\b/i).pop() ?? o.label), ...(o.aliases ?? []).flatMap(words)].filter((w) => !SKIP.has(w));
    const score = heard.reduce((n, h) => n + (own.includes(h) ? 2 : h.length >= 3 && own.some((w) => w.startsWith(h) || h.startsWith(w)) ? 1 : 0), 0);
    return { value: o.value, score };
  });
  const top = Math.max(...scored.map((x) => x.score));
  const best = scored.filter((x) => x.score === top);
  return top > 0 && best.length === 1 ? best[0].value : null;
}
