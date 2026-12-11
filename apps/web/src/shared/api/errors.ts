import { isErrorCode } from '@odin/shared';
import type { ErrorCode } from '@odin/shared';

const GENERIC_MESSAGE = 'Something went wrong. Please try again.';

/** A non-2xx API response, parsed from the `{ error: { code, message, details? } }` envelope. */
export class ApiError extends Error {
  override readonly name = 'ApiError';

  constructor(
    readonly status: number,
    readonly code: ErrorCode,
    message: string,
    readonly details?: unknown,
    /** From `Retry-After` (sent with `429 RATE_LIMITED`); null when absent. */
    readonly retryAfterSeconds: number | null = null,
  ) {
    super(message);
  }

  /** Never throws: a body that isn't the envelope (e.g. a proxy's 502 page) is a generic error. */
  static async fromResponse(response: Response): Promise<ApiError> {
    const retryAfter = parseRetryAfter(response.headers.get('Retry-After'));
    const body: unknown = await response.json().catch(() => null);
    const envelope = readEnvelope(body);
    if (!envelope)
      return new ApiError(
        response.status,
        'INTERNAL_ERROR',
        GENERIC_MESSAGE,
        undefined,
        retryAfter,
      );
    return new ApiError(
      response.status,
      envelope.code,
      envelope.message,
      envelope.details,
      retryAfter,
    );
  }
}

/** Whether `error` is an API response with one of `statuses`, e.g. a 404 to tell apart. */
export function isApiStatus(error: unknown, ...statuses: number[]): boolean {
  return error instanceof ApiError && statuses.includes(error.status);
}

/** The request never got a response (offline, DNS, the server is down). */
export class NetworkError extends Error {
  override readonly name = 'NetworkError';

  constructor(cause: unknown) {
    super("Can't reach the server", { cause });
  }
}

function parseRetryAfter(value: string | null): number | null {
  if (value === null) return null;
  const seconds = Number.parseInt(value, 10);
  return Number.isFinite(seconds) && seconds >= 0 ? seconds : null;
}

function readEnvelope(
  body: unknown,
): { code: ErrorCode; message: string; details?: unknown } | null {
  if (typeof body !== 'object' || body === null || !('error' in body)) return null;
  const { error } = body;
  if (typeof error !== 'object' || error === null) return null;
  const { code, message, details } = error as Record<string, unknown>;
  if (!isErrorCode(code) || typeof message !== 'string') return null;
  return { code, message, details };
}

const FIELD_ERROR_CODES: ReadonlySet<ErrorCode> = new Set(['VALIDATION_ERROR', 'CONFLICT']);

function isFieldDetail(value: unknown): value is { field: string; message: string } {
  if (typeof value !== 'object' || value === null) return false;
  const { field, message } = value as Record<string, unknown>;
  return typeof field === 'string' && typeof message === 'string';
}

/**
 * A server `VALIDATION_ERROR` or `CONFLICT` as `{ field: message }` (the first message per
 * field), to show next to form fields. Empty for any other error.
 */
export function fieldErrors(error: unknown): Readonly<Record<string, string>> {
  if (!(error instanceof ApiError) || !FIELD_ERROR_CODES.has(error.code)) return {};
  if (!Array.isArray(error.details)) return {};
  return error.details
    .filter(isFieldDetail)
    .reduce<Record<string, string>>(
      (errors, { field, message }) => (field in errors ? errors : { ...errors, [field]: message }),
      {},
    );
}
