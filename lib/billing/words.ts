/**
 * Section 12.1 — amount in words, Indian system (thousand, lakh, crore), for the bill PDF and print
 * view: 1922 → "One Thousand Nine Hundred Twenty Two Rupees Only",
 * 125000 → "One Lakh Twenty Five Thousand Rupees Only". Paise, when present, are added
 * ("… Rupees and Fifty Paise Only"). Pure.
 */

const ONES = [
  "", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten",
  "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen",
];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

/** 0–99. */
function twoDigits(n: number): string {
  if (n < 20) return ONES[n];
  return [TENS[Math.floor(n / 10)], ONES[n % 10]].filter(Boolean).join(" ");
}

/** 0–999. */
function threeDigits(n: number): string {
  const h = Math.floor(n / 100);
  return [h ? `${ONES[h]} Hundred` : "", twoDigits(n % 100)].filter(Boolean).join(" ");
}

/** A whole number in Indian-system words; "Zero" for 0. Crores above 99 repeat the system ("One Hundred Crore"). */
export function numberInWords(n: number): string {
  if (!Number.isFinite(n) || n < 0) throw new Error(`numberInWords: expected a non-negative number, got ${n}`);
  n = Math.floor(n);
  if (n === 0) return "Zero";
  const crore = Math.floor(n / 10_000_000);
  const lakh = Math.floor((n % 10_000_000) / 100_000);
  const thousand = Math.floor((n % 100_000) / 1000);
  const rest = n % 1000;
  return [
    crore ? `${numberInWords(crore)} Crore` : "",
    lakh ? `${twoDigits(lakh)} Lakh` : "",
    thousand ? `${twoDigits(thousand)} Thousand` : "",
    rest ? threeDigits(rest) : "",
  ]
    .filter(Boolean)
    .join(" ");
}

/** "One Thousand Nine Hundred Twenty Two Rupees Only" (paise added when not zero). */
export function amountInWords(amount: number): string {
  const paiseTotal = Math.round(amount * 100);
  const rupees = Math.floor(paiseTotal / 100);
  const paise = paiseTotal % 100;
  const r = `${numberInWords(rupees)} ${rupees === 1 ? "Rupee" : "Rupees"}`;
  return paise ? `${r} and ${twoDigits(paise)} Paise Only` : `${r} Only`;
}
