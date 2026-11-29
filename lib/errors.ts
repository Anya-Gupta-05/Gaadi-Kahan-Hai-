/**
 * Errors with a stable code (lib/types.ts ErrorCode), an English and a Hindi message, and the
 * HTTP status the API should use. Thrown by lib/trips; turned into { ok: false, error } by lib/http.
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

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly messageHi?: string;
  readonly details?: unknown;

  constructor(code: ErrorCode, message: string, messageHi?: string, details?: unknown) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.messageHi = messageHi;
    this.details = details;
  }

  get status(): number {
    return STATUS[this.code];
  }

  toApiError(): ApiError {
    const e: ApiError = { code: this.code, message: this.message };
    if (this.messageHi) e.messageHi = this.messageHi;
    if (this.details !== undefined) e.details = this.details;
    return e;
  }
}

export const notFound = (what: string, id: string, hi?: string) =>
  new AppError("NOT_FOUND", `${what} not found: ${id}`, hi ?? `${what} नहीं मिला`);
