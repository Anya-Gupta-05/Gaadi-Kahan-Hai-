import { getDb } from "@/lib/db";
import { handle, ok } from "@/lib/http";
import { runTick } from "@/lib/trips/tick";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/tick — evaluates time-based rules (auto-run toll crossings, missed checkpoints). The
 * UI calls it while polling; there are no background timers anywhere (CLAUDE.md section 13).
 */
export async function POST(): Promise<Response> {
  return handle(() => ok(runTick(getDb())));
}
