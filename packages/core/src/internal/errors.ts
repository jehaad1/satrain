/** Stable machine-readable error codes (documented in `docs/generated/errors`). */
export type SatrainErrorCode =
  | "E_INTERNAL"
  | "E_INVALID_ARGUMENT"
  | "E_SCHEMA"
  | "E_UNSUPPORTED"
  | "E_LIMIT"
  | "E_NOT_FOUND"
  | "E_POLICY"
  | "E_CONFLICT"
  | "E_IO"
  | "E_FEATURE"
  | "E_STORE"
  | "E_SAVE_MISMATCH"
  | "E_NO_LEADER"
  | "E_ABORTED"
  | "E_DESTROYED"
  | "E_AI_FAILED"
  | "E_AI_RATE_LIMITED"
  | "E_AI_QUOTA"
  | "E_AI_ABORTED"
  | "E_AI_BAD_OUTPUT"
  | "E_AI_UNAUTHORIZED";

/**
 * The single error type thrown or returned by Satrain. Expected failures use `Result`; this is for programmer errors.
 * @example
 * ```tsx
 * import { SatrainError } from "@satrain/core";
 *
 * export const codeOf = (error: unknown) =>
 *   error instanceof SatrainError ? error.code : "unknown";
 * ```
 */
export class SatrainError extends Error {
  /** Stable code for programmatic handling. */
  readonly code: SatrainErrorCode;
  /** Optional structured, JSON-safe context (never contains document content). */
  readonly details: Readonly<Record<string, unknown>> | undefined;

  constructor(
    code: SatrainErrorCode,
    message: string,
    details?: Readonly<Record<string, unknown>>,
    options?: { readonly cause?: unknown },
  ) {
    super(message, options);
    this.name = "SatrainError";
    this.code = code;
    this.details = details;
  }
}

/** Exhaustiveness helper for discriminated unions. */
export function assertNever(value: never, what = "value"): never {
  throw new SatrainError("E_INTERNAL", `Unhandled ${what}: ${JSON.stringify(value)}`);
}

/** Convert any thrown value into a `SatrainError`, preserving the original as `cause`. */
export function toSatrainError(
  error: unknown,
  fallback: SatrainErrorCode = "E_INTERNAL",
): SatrainError {
  if (error instanceof SatrainError) return error;
  const message = error instanceof Error ? error.message : String(error);
  return new SatrainError(fallback, message, undefined, { cause: error });
}
