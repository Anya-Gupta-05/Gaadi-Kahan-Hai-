/**
 * Section 8.1 — normalisation, the first step for every utterance.
 *
 * Input can be Roman Hinglish, Devanagari, English or mixed, with Wispr Flow punctuation and
 * capitals ("MP-20-3333, 70mm, 30 tons, ₹61 per ton."). Output:
 * - `heard`: cleaned text to show the user (lowercase, no punctuation, no filler)
 * - `tokens`: matchKey() words for parsing (also without honorifics; correction markers kept)
 */
import {
  FILLER_PHRASES,
  FILLER_WORDS,
  HIDDEN_FROM_HEARD,
  HONORIFICS,
  PHRASE_REWRITES,
} from "./lexicon";
import { matchKey, toAsciiDigits } from "./text";

export type Normalized = {
  heard: string;
  tokens: string[];
};

/** Replaces each occurrence of a word sequence `from` with `to`. */
export function rewritePhrases(words: string[], rules: [string[], string[]][]): string[] {
  const out: string[] = [];
  let i = 0;
  outer: while (i < words.length) {
    for (const [from, to] of rules) {
      if (from.every((w, k) => words[i + k] !== undefined && matchKey(words[i + k]) === w)) {
        out.push(...to);
        i += from.length;
        continue outer;
      }
    }
    out.push(words[i]);
    i++;
  }
  return out;
}

/** Character-level cleanup: NFC, digits, punctuation, spacing. Returns lowercase words. */
export function cleanWords(text: string): string[] {
  let s = toAsciiDigits(text.normalize("NFC")).replace(/[​-‍﻿]/g, "");
  // Indian / international digit grouping: 1,00,000 and 100,000 → 100000.
  s = s.replace(/(?<!\d)\d{1,3}(?:,\d{2})*,\d{3}(?!\d)/g, (m) => m.replace(/,/g, ""));
  s = s.toLowerCase();
  s = s.replace(/₹/g, " ₹ ").replace(/[।॥]/g, " "); // ₹ as its own word; danda → space
  // Split letters from digits: "70mm" → "70 mm", "mp20ga3333" → "mp 20 ga 3333".
  s = s.replace(/(\d)(?=[a-zऀ-ॿ])/g, "$1 ").replace(/([a-zऀ-ॿ])(?=\d)/g, "$1 ");
  // Keep letters, digits, Devanagari, ₹ and '.'; everything else becomes a space.
  s = s.replace(/[^a-z0-9ऀ-ॿ₹.\s]/g, " ");
  // '.' survives only inside a number ("30.2").
  s = s.replace(/(?<!\d)\.|\.(?!\d)/g, " ");
  return s.split(/\s+/).filter(Boolean);
}

/** Section 8.1 normalisation. */
export function normalize(text: string): Normalized {
  let words = cleanWords(text);
  words = rewritePhrases(words, PHRASE_REWRITES);
  words = rewritePhrases(
    words,
    FILLER_PHRASES.map((p) => [p, []] as [string[], string[]]),
  );
  words = words.filter((w) => !FILLER_WORDS.has(matchKey(w)));

  const heard = words.filter((w) => !HIDDEN_FROM_HEARD.has(matchKey(w))).join(" ");
  const tokens = words.map(matchKey).filter((w) => !HONORIFICS.has(w));
  return { heard, tokens };
}

/** Tokens for an alias or label, normalised the same way as speech. */
export function aliasTokens(alias: string): string[] {
  return normalize(alias).tokens;
}
