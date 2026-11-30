import { getCatalog, getDb } from "@/lib/db";
import { handle, ok, readBody } from "@/lib/http";
import { parseContactText } from "@/lib/parser/contacts";
import { ParseContactBodySchema, type ContactDraft } from "@/lib/types";

export const runtime = "nodejs";

/** POST /api/customers/parse { kind: "customer" | "site", text } → ContactDraft. Fills the form; saves nothing. */
export async function POST(req: Request): Promise<Response> {
  return handle(async () => {
    const body = await readBody(req, ParseContactBodySchema);
    return ok<ContactDraft>(parseContactText(body.kind, body.text, getCatalog(getDb())));
  });
}
