import { getDb } from "@/lib/db";
import { handle, ok } from "@/lib/http";
import { cancelPending } from "@/lib/trips/commands";

export const runtime = "nodejs";

/** POST /api/command/[id]/cancel → CancelResult. */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  return handle(async () => {
    const { id } = await params;
    return ok(cancelPending(getDb(), id));
  });
}
