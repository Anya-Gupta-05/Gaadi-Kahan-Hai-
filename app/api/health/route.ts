import { getDb } from "@/lib/db";
import type { ApiResponse, Health } from "@/lib/types";

export const runtime = "nodejs";

/** GET /api/health → { ok: true, data: { status: "ok", db: "ok" | "error" } } */
export function GET(): Response {
  let db: Health["db"] = "ok";
  try {
    getDb().prepare("SELECT 1").get();
  } catch (err) {
    console.error("health: database check failed", err);
    db = "error";
  }
  const body: ApiResponse<Health> = { ok: true, data: { status: "ok", db } };
  return Response.json(body);
}
