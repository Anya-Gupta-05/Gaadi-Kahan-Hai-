import { getDb } from "@/lib/db";
import { handle, ok, readBody } from "@/lib/http";
import { handleCommand } from "@/lib/trips/commands";
import { CommandBodySchema } from "@/lib/types";

export const runtime = "nodejs";

/** POST /api/command { text, source } → CommandResult (never executes side effects). */
export async function POST(req: Request): Promise<Response> {
  return handle(async () => ok(handleCommand(getDb(), await readBody(req, CommandBodySchema))));
}
