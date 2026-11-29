import { getDb } from "@/lib/db";
import { handle, ok, readBody } from "@/lib/http";
import { dispatchTripById } from "@/lib/trips/service";
import { TripActionBodySchema } from "@/lib/types";

export const runtime = "nodejs";

/** POST /api/trips/[id]/dispatch — button equivalent of "MP 20 3333 nikal gayi". */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  return handle(async () => {
    const { id } = await params;
    return ok(dispatchTripById(getDb(), id, await readBody(req, TripActionBodySchema)));
  });
}
