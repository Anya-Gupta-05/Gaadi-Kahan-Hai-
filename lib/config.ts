/**
 * Runtime settings from environment variables. Every variable is optional; with none set the
 * app runs fully on the offline rule parser (CLAUDE.md section 10). Server-only: never import
 * from client components (keys must not reach the browser).
 */
import type { Capabilities } from "./types";

const env = (name: string): string => (process.env[name] ?? "").trim();

export function getAiProvider(): Capabilities["aiProvider"] {
  if (env("ANTHROPIC_API_KEY")) return "anthropic";
  if (env("OPENAI_API_KEY")) return "openai";
  return null;
}

export function isPublicDemo(): boolean {
  return env("PUBLIC_DEMO").toLowerCase() === "true";
}

/** 1 real second = DEMO_TIME_SCALE demo seconds (default 60: 1 real second = 1 demo minute). */
export function getDemoTimeScale(): number {
  const n = Number(env("DEMO_TIME_SCALE"));
  return Number.isFinite(n) && n > 0 ? n : 60;
}

export function getCapabilities(): Capabilities {
  const aiProvider = getAiProvider();
  return {
    voiceInput: "WISPR_FLOW_AND_BROWSER",
    parser: aiProvider ? "AI_AND_RULES" : "RULES",
    aiProvider,
    voiceOutput: "BROWSER",
    publicDemo: isPublicDemo(),
    demoTimeScale: getDemoTimeScale(),
  };
}

/** Real milliseconds for a span of demo minutes (DEMO_TIME_SCALE 60: 1 demo minute = 1 real second). */
export function demoMinutesToMs(minutes: number): number {
  return (minutes * 60_000) / getDemoTimeScale();
}
