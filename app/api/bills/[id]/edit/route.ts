import { getDb } from "@/lib/db";
import { handle, ok, readBody } from "@/lib/http";
import { editBillById } from "@/lib/trips/service";
import { EditBillBodySchema } from "@/lib/types";

export const runtime = "nodejs";

/** POST /api/bills/[id]/edit { quantityTons?, ratePerTon?, notes? } (drafts only; recalculates) → BillActionResult. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  return handle(async () => {
    const { id } = await params;
    return ok(editBillById(getDb(), id, await readBody(req, EditBillBodySchema)));
  });
}
