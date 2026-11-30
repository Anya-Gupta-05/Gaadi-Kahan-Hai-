import { getDb } from "@/lib/db";
import { handle, ok, readBody } from "@/lib/http";
import { arriveById } from "@/lib/trips/service";
import { TripActionBodySchema } from "@/lib/types";

export const runtime = "nodejs";

/** POST /api/trips/[id]/arrive — arrival at the weighbridge; three-way messages. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  return handle(async () => {
    const { id } = await params;
    return ok(arriveById(getDb(), id, await readBody(req, TripActionBodySchema)));
  });
}
