import { AppError, type ErrorCode, type FieldErrors } from "@/lib/errors";

// What server actions return. Expected failures are values, not exceptions,
// so forms can show them; unexpected ones still throw to the error boundary.
export type Result<T> =
  | { ok: true; data: T }
  | { ok: false; error: { code: ErrorCode; message: string; fields?: FieldErrors } };

export function ok<T>(data: T): Result<T> {
  return { ok: true, data };
}

export function fail(code: ErrorCode, message: string, fields?: FieldErrors): Result<never> {
  return { ok: false, error: { code, message, fields } };
}

// Turns an expected AppError into a failed Result; anything else is rethrown as a bug.
export function toResult(error: unknown): Result<never> {
  if (error instanceof AppError) return fail(error.code, error.message, error.fields);
  throw error;
}
