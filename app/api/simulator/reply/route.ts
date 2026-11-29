import { getDb } from "@/lib/db";
import { handle, ok, readBody } from "@/lib/http";
import { handleSimulatorReply } from "@/lib/trips/simulator";
import { SimulatorReplyBodySchema } from "@/lib/types";

export const runtime = "nodejs";

/** POST /api/simulator/reply { contactRole, contactId, text } → SimulatorReplyResult. */
export async function POST(req: Request): Promise<Response> {
  return handle(async () => ok(handleSimulatorReply(getDb(), await readBody(req, SimulatorReplyBodySchema))));
}
