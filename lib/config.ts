/**
 * Runtime settings from environment variables. The only one is optional (DEMO_TIME_SCALE); the app
 * needs no keys and no .env (CLAUDE.md section 2). There is no AI parser: understanding speech is
 * the offline rule parser (section 8), so no AI keys exist. Server-only.
 */
import type { Capabilities } from "./types";

const env = (name: string): string => (process.env[name] ?? "").trim();

/** 1 real second = DEMO_TIME_SCALE demo seconds (default 60: 1 real second = 1 demo minute). */
export function getDemoTimeScale(): number {
  const n = Number(env("DEMO_TIME_SCALE"));
  return Number.isFinite(n) && n > 0 ? n : 60;
}

export function getCapabilities(): Capabilities {
  return {
    voiceInput: "WISPR_FLOW_AND_BROWSER",
    parser: "RULES",
    voiceOutput: "BROWSER",
    demoTimeScale: getDemoTimeScale(),
  };
}

/** Real milliseconds for a span of demo minutes (DEMO_TIME_SCALE 60: 1 demo minute = 1 real second). */
export function demoMinutesToMs(minutes: number): number {
  return (minutes * 60_000) / getDemoTimeScale();
}
