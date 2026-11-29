import { getDb } from "@/lib/db";
import { handle, ok, readQuery } from "@/lib/http";
import { getState } from "@/lib/trips/state";
import { StateQuerySchema } from "@/lib/types";

export const runtime = "nodejs";

/** GET /api/state?since=ISO → StateResponse. Pass data.serverTime back as `since`. */
export async function GET(req: Request): Promise<Response> {
  return handle(() => ok(getState(getDb(), readQuery(req, StateQuerySchema).since)));
}
