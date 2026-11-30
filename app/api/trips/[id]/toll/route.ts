import { getDb } from "@/lib/db";
import { handle, ok, readBody } from "@/lib/http";
import { crossTollById } from "@/lib/trips/service";
import { TripActionBodySchema } from "@/lib/types";

export const runtime = "nodejs";

/** POST /api/trips/[id]/toll — the next toll crossing (409 when no toll is left). */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  return handle(async () => {
    const { id } = await params;
    return ok(crossTollById(getDb(), id, await readBody(req, TripActionBodySchema)));
  });
}
