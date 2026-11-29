import { getDb, nowIso, resetDatabase } from "@/lib/db";
import { handle, ok } from "@/lib/http";
import type { ResetResult } from "@/lib/types";

export const runtime = "nodejs";

/** POST /api/demo/reset — wipes everything and reloads the seed data. */
export async function POST(): Promise<Response> {
  return handle(() => {
    resetDatabase(getDb());
    return ok<ResetResult>({ resetAt: nowIso() });
  });
}
