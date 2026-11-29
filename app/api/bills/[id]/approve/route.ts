import { getDb } from "@/lib/db";
import { handle, ok, readBody } from "@/lib/http";
import { approveBillById } from "@/lib/trips/service";
import { ApproveBillBodySchema } from "@/lib/types";

export const runtime = "nodejs";

/** POST /api/bills/[id]/approve { approvedBy: "ACCOUNTANT" | "OWNER" } → BillActionResult. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  return handle(async () => {
    const { id } = await params;
    return ok(approveBillById(getDb(), id, await readBody(req, ApproveBillBodySchema)));
  });
}
