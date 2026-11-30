import { loadBillDocument } from "@/lib/billing/document";
import { renderBillPdf } from "@/lib/billing/pdf";
import { getDb } from "@/lib/db";
import { handle } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/bills/[id]/pdf → the bill / delivery challan as a PDF (404 JSON for an unknown id). */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  return handle(async () => {
    const { id } = await params;
    const doc = loadBillDocument(getDb(), id);
    const pdf = await renderBillPdf(doc);
    const file = `${doc.invoiceLabel.replace(/[^A-Za-z0-9-]+/g, "-")}.pdf`;
    return new Response(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${file}"`,
        "Cache-Control": "no-store",
      },
    });
  });
}
