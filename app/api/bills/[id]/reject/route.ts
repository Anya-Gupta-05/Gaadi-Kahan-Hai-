import { getDb } from "@/lib/db";
import { handle, ok, readBody } from "@/lib/http";
import { rejectBillById } from "@/lib/trips/service";
import { RejectBillBodySchema } from "@/lib/types";

export const runtime = "nodejs";

/** POST /api/bills/[id]/reject { note } (trip goes back to LOADING) → BillActionResult. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  return handle(async () => {
    const { id } = await params;
    return ok(rejectBillById(getDb(), id, await readBody(req, RejectBillBodySchema)));
  });
}
