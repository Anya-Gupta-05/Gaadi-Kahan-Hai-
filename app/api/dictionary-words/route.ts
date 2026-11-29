import { getCatalog, getDb } from "@/lib/db";
import { handle } from "@/lib/http";
import { dictionaryWords } from "@/lib/trips/dictionary";

export const runtime = "nodejs";

/**
 * GET /api/dictionary-words → text/plain, one word per line, for pasting into the
 * Wispr Flow Dictionary. (Plain text on purpose: it is copied straight to the clipboard.)
 */
export async function GET(): Promise<Response> {
  return handle(
    () =>
      new Response(dictionaryWords(getCatalog(getDb())).join("\n") + "\n", {
        headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
      }),
  );
}
