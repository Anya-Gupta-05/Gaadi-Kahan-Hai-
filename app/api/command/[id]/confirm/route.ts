import { getDb } from "@/lib/db";
import { handle, ok, readBody } from "@/lib/http";
import { confirmPending } from "@/lib/trips/commands";
import { ConfirmBodySchema } from "@/lib/types";

export const runtime = "nodejs";

/** POST /api/command/[id]/confirm { skipMessages? } → ExecutionResult (idempotent). */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  return handle(async () => {
    const { id } = await params;
    return ok(confirmPending(getDb(), id, await readBody(req, ConfirmBodySchema)));
  });
}
