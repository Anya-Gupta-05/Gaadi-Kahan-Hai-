import { nowIso } from "@/lib/db";
import { handle, ok } from "@/lib/http";
import type { TickResult } from "@/lib/types";

export const runtime = "nodejs";

/**
 * POST /api/tick — evaluates time-based rules (missed checkpoints, auto-run toll crossings).
 * Stub for now: Phase 6 fills it in. No background timers anywhere (CLAUDE.md section 13).
 */
export async function POST(): Promise<Response> {
  return handle(() => ok<TickResult>({ now: nowIso(), messages: [], events: [] }));
}
