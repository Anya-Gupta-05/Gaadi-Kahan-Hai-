/**
 * Low-level text helpers shared by the parser: matching keys and fuzzy string distances.
 * Pure functions, no dependencies.
 */

const DEVANAGARI_DIGITS = "०१२३४५६७८९";

/** Devanagari digits ०–९ → 0–9. */
export function toAsciiDigits(s: string): string {
  return s.replace(/[०-९]/g, (d) => String(DEVANAGARI_DIGITS.indexOf(d)));
}

export const DEVANAGARI_RE = /[ऀ-ॿ]/;

/**
 * Key used for every comparison (aliases, keywords, number words). NFC, lowercase, and
 * Devanagari spelling variants folded together so they compare equal:
 * nukta dropped (ड़ → ड, ज़ → ज), chandrabindu → anusvara (हाँ → हां), ॉ/ऑ → ा/आ (ऑर्डर → आर्डर),
 * zero-width joiners removed.
 */
export function matchKey(word: string): string {
  return word
    .normalize("NFC")
    .toLowerCase()
    .replace(/़/g, "")
    .replace(/ँ/g, "ं")
    .replace(/ॉ/g, "ा")
    .replace(/ऑ/g, "आ")
    .replace(/[​-‍﻿]/g, "");
}

/** Length in code points (Devanagari vowel signs count as one each). */
export const cpLength = (s: string): number => Array.from(s).length;

/** Levenshtein edit distance over code points. */
export function levenshtein(a: string, b: string): number {
  const A = Array.from(a);
  const B = Array.from(b);
  if (A.length === 0) return B.length;
  if (B.length === 0) return A.length;
  let prev = Array.from({ length: B.length + 1 }, (_, j) => j);
  for (let i = 1; i <= A.length; i++) {
    const cur = [i];
    for (let j = 1; j <= B.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (A[i - 1] === B[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[B.length];
}

/** Jaro-Winkler similarity in [0, 1] over code points (prefix scale 0.1, max prefix 4). */
export function jaroWinkler(a: string, b: string): number {
  const A = Array.from(a);
  const B = Array.from(b);
  if (A.length === 0 && B.length === 0) return 1;
  if (A.length === 0 || B.length === 0) return 0;
  const range = Math.max(0, Math.floor(Math.max(A.length, B.length) / 2) - 1);
  const aMatched = new Array<boolean>(A.length).fill(false);
  const bMatched = new Array<boolean>(B.length).fill(false);
  let matches = 0;
  for (let i = 0; i < A.length; i++) {
    const lo = Math.max(0, i - range);
    const hi = Math.min(B.length - 1, i + range);
    for (let j = lo; j <= hi; j++) {
      if (!bMatched[j] && A[i] === B[j]) {
        aMatched[i] = bMatched[j] = true;
        matches++;
        break;
      }
    }
  }
  if (matches === 0) return 0;
  let transpositions = 0;
  let k = 0;
  for (let i = 0; i < A.length; i++) {
    if (!aMatched[i]) continue;
    while (!bMatched[k]) k++;
    if (A[i] !== B[k]) transpositions++;
    k++;
  }
  const jaro = (matches / A.length + matches / B.length + (matches - transpositions / 2) / matches) / 3;
  let prefix = 0;
  while (prefix < 4 && prefix < A.length && prefix < B.length && A[prefix] === B[prefix]) prefix++;
  return jaro + prefix * 0.1 * (1 - jaro);
}
