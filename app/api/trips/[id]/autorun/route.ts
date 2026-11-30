import { getDb } from "@/lib/db";
import { handle, ok, readBody } from "@/lib/http";
import { setAutoRunById } from "@/lib/trips/service";
import { AutoRunBodySchema } from "@/lib/types";

export const runtime = "nodejs";

/** POST /api/trips/[id]/autorun { on } — start or stop "Auto-run trip" (driven by /api/tick). */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  return handle(async () => {
    const { id } = await params;
    return ok(setAutoRunById(getDb(), id, await readBody(req, AutoRunBodySchema)));
  });
}
