/**
 * Errors with a stable code (lib/types.ts ErrorCode), an English, a Hindi (Devanagari) and a
 * Hinglish message, and the HTTP status the API should use. Thrown by lib/trips; turned into { ok: false, error } by lib/http.
 */
import type { ApiError, ErrorCode } from "./types";

const STATUS: Record<ErrorCode, number> = {
  VALIDATION_ERROR: 400,
  NOT_FOUND: 404,
  INVALID_TRANSITION: 409,
  BILL_NOT_APPROVED: 409,
  BILL_ALREADY_APPROVED: 409,
  TRUCK_BUSY: 409,
  PENDING_NOT_ACTIVE: 409,
  RATE_LIMITED: 429,
  INTERNAL_ERROR: 500,
};

/** The owner-facing translations of an error: Devanagari Hindi and Hinglish (Roman Hindi). */
export type HindiText = string | { hi: string; hinglish: string };

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly messageHi?: string;
  readonly messageHinglish?: string;
  readonly details?: unknown;

  /** `hindi` is the Devanagari text, or { hi, hinglish } to give both translations. */
  constructor(code: ErrorCode, message: string, hindi?: HindiText, details?: unknown) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.messageHi = typeof hindi === "string" ? hindi : hindi?.hi;
    this.messageHinglish = typeof hindi === "string" ? undefined : hindi?.hinglish;
    this.details = details;
  }

  get status(): number {
    return STATUS[this.code];
  }

  toApiError(): ApiError {
    const e: ApiError = { code: this.code, message: this.message };
    if (this.messageHi) e.messageHi = this.messageHi;
    if (this.messageHinglish) e.messageHinglish = this.messageHinglish;
    if (this.details !== undefined) e.details = this.details;
    return e;
  }
}

export const notFound = (what: string, id: string, hi?: HindiText) =>
  new AppError("NOT_FOUND", `${what} not found: ${id}`, hi ?? { hi: `${what} नहीं मिला`, hinglish: `${what} nahi mila` });
