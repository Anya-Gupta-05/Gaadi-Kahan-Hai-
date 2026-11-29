/**
 * Section 8.4 — which intent an utterance expresses.
 *
 * detectSignals() finds keyword phrases (longest first, each word used once, so "nahi chahiye"
 * is CANCEL and not CREATE_ORDER, and "bill pass" is APPROVE_BILL and not CREATE_BILL).
 * chooseIntent() scores each intent by signals (×3) plus supporting fields found, and prefers
 * the one with the most support (section 8.4: "prefer the one with the most supporting fields").
 */
import type { ContactRole, Intent } from "../types";
import { BARE_NEGATIONS, DONT_SEND, INTENT_SIGNALS, ROLE_WORDS } from "./lexicon";

export type Signals = Map<Intent, number>;

const ALL_PHRASES: { intent: Intent; words: string[] }[] = Object.entries(INTENT_SIGNALS)
  .flatMap(([intent, list]) => (list ?? []).map((words) => ({ intent: intent as Intent, words })))
  .sort((a, b) => b.words.length - a.words.length);

/** Counts keyword phrases per intent. */
export function detectSignals(tokens: string[]): Signals {
  const used = new Array<boolean>(tokens.length).fill(false);
  const signals: Signals = new Map();
  for (const { intent, words } of ALL_PHRASES) {
    for (let i = 0; i + words.length <= tokens.length; i++) {
      if (words.every((w, k) => tokens[i + k] === w && !used[i + k])) {
        for (let k = 0; k < words.length; k++) used[i + k] = true;
        signals.set(intent, (signals.get(intent) ?? 0) + 1);
      }
    }
  }
  return signals;
}

/** What was found in the text (or the chat context) that supports each intent. */
export type Support = {
  customer: boolean;
  site: boolean;
  material: boolean;
  quantity: boolean;
  rate: boolean;
  truck: boolean;
  driver: boolean;
  /** A trip known from the chat context (receiver / weighbridge / driver chat). */
  contextTrip: boolean;
};

const SUPPORT: Partial<Record<Intent, (s: Support) => number>> = {
  CREATE_ORDER: (s) => +s.customer + +s.site + +s.material + +s.quantity,
  ASSIGN_TRUCK: (s) => +s.truck + +s.driver,
  CREATE_BILL: (s) => +s.truck + +s.quantity + +s.rate,
  APPROVE_BILL: (s) => +s.truck,
  DISPATCH: (s) => +s.truck,
  STATUS_QUERY: (s) => +(s.truck || s.driver),
  REPORT_WEIGHT: (s) => +s.truck + +s.quantity + +s.contextTrip,
  CONFIRM_DELIVERY: (s) => +s.contextTrip + +s.truck,
};

/** Order used to break ties (more specific intents first). */
const TIE_ORDER: Intent[] = [
  "APPROVE_BILL",
  "REPORT_WEIGHT",
  "CONFIRM_DELIVERY",
  "DISPATCH",
  "STATUS_QUERY",
  "CREATE_BILL",
  "ASSIGN_TRUCK",
  "CREATE_ORDER",
];

export type IntentChoice = { intent: Intent; signals: number; support: number };

export function chooseIntent(signals: Signals, s: Support): IntentChoice {
  const anyEntity = s.customer || s.site || s.material || s.quantity || s.rate || s.truck || s.driver;
  const candidates: IntentChoice[] = [];
  for (const intent of TIE_ORDER) {
    const sig = signals.get(intent) ?? 0;
    const support = SUPPORT[intent]?.(s) ?? 0;
    // Intents that can be recognised from fields alone, without a keyword:
    const inferred =
      (intent === "CREATE_ORDER" && (s.customer || s.site) && (s.material || s.quantity)) ||
      (intent === "CREATE_BILL" && s.truck && s.quantity && s.rate);
    if (sig > 0 || inferred) candidates.push({ intent, signals: sig, support });
  }
  if (candidates.length) {
    const score = (c: IntentChoice) => c.signals * 3 + c.support;
    candidates.sort((a, b) => score(b) - score(a) || TIE_ORDER.indexOf(a.intent) - TIE_ORDER.indexOf(b.intent));
    return candidates[0];
  }
  // Yes / no only count when nothing else was said.
  if (!anyEntity) {
    if (signals.get("CANCEL")) return { intent: "CANCEL", signals: signals.get("CANCEL")!, support: 0 };
    if (signals.get("CONFIRM")) return { intent: "CONFIRM", signals: signals.get("CONFIRM")!, support: 0 };
  }
  return { intent: "UNKNOWN", signals: 0, support: 0 };
}

/** "nahi" / "no" on its own. */
export function isBareNegation(tokens: string[]): boolean {
  return tokens.length > 0 && tokens.length <= 2 && tokens.every((t) => BARE_NEGATIONS.has(t));
}

/** "receiver ko mat bhejo" → ["RECEIVER_REP"] (section 8.6). Empty when not a partial confirmation. */
export function detectSkipRoles(tokens: string[]): ContactRole[] {
  const saysDontSend = DONT_SEND.some((p) => tokens.some((_, i) => p.every((w, k) => tokens[i + k] === w)));
  if (!saysDontSend) return [];
  const roles = new Set<ContactRole>();
  for (const t of tokens) {
    const role = ROLE_WORDS.get(t);
    if (role) roles.add(role);
  }
  return [...roles];
}
