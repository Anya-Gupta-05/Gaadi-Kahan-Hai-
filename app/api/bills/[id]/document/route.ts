import { loadBillDocument } from "@/lib/billing/document";
import { getDb } from "@/lib/db";
import { handle, ok } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/bills/[id]/document → everything printed on the bill, incl. e-way bill fields when needed. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  return handle(async () => {
    const { id } = await params;
    return ok(loadBillDocument(getDb(), id));
  });
}
