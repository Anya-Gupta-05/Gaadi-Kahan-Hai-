/**
 * Route-handler helpers: every API route returns { ok: true, data } or { ok: false, error }
 * (section 16). Bodies and queries are validated with zod; AppError keeps its code and status.
 */
import { ZodError, type z } from "zod";
import { AppError } from "./errors";
import type { ApiFailure, ApiSuccess } from "./types";

export const ok = <T>(data: T, status = 200): Response => Response.json({ ok: true, data } satisfies ApiSuccess<T>, { status });

export function fail(e: AppError): Response {
  return Response.json({ ok: false, error: e.toApiError() } satisfies ApiFailure, { status: e.status });
}

/** Parses a JSON body with a schema (an empty body counts as {}). */
export async function readBody<S extends z.ZodType>(req: Request, schema: S): Promise<z.infer<S>> {
  const text = await req.text();
  let raw: unknown = {};
  if (text.trim()) {
    try {
      raw = JSON.parse(text);
    } catch {
      throw new AppError("VALIDATION_ERROR", "Body is not valid JSON", { hi: "गलत अनुरोध", hinglish: "Galat request" });
    }
  }
  return schema.parse(raw);
}

export function readQuery<S extends z.ZodType>(req: Request, schema: S): z.infer<S> {
  const params = Object.fromEntries(new URL(req.url).searchParams.entries());
  return schema.parse(params);
}

/** Wraps a handler: converts AppError / ZodError / anything else into an error response. */
export async function handle(fn: () => Promise<Response> | Response): Promise<Response> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof AppError) return fail(e);
    if (e instanceof ZodError) {
      return fail(new AppError("VALIDATION_ERROR", "Invalid request", { hi: "गलत अनुरोध", hinglish: "Galat request" }, e.issues.map((i) => ({ path: i.path.join("."), message: i.message }))));
    }
    console.error("API error", e);
    return fail(new AppError("INTERNAL_ERROR", "Something went wrong", { hi: "कुछ गड़बड़ हो गई", hinglish: "Kuch gadbad ho gayi" }));
  }
}
