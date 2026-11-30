import { getDb, nowIso, resetDatabase } from "@/lib/db";
import { handle, ok } from "@/lib/http";
import type { ResetResult } from "@/lib/types";

export const runtime = "nodejs";

/** POST /api/demo/reset — wipes everything and reloads the seed data and the demo trips. */
export async function POST(): Promise<Response> {
  return handle(() => {
    resetDatabase(getDb(), undefined, { demoTrips: true });
    return ok<ResetResult>({ resetAt: nowIso() });
  });
}
