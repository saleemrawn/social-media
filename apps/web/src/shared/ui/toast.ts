import { toast } from 'sonner';
import { ApiError, NetworkError } from '@/shared/api/errors';

/** Spec section 11: about 3 s for success and about 5 s for errors. */
export const SUCCESS_TOAST_MS = 3000;
export const ERROR_TOAST_MS = 5000;

const FALLBACK_MESSAGE = 'Something went wrong. Please try again.';

/** The friendly toast text for a failed request (spec section 11, Toasts). */
function messageFor(error: unknown): string {
  if (error instanceof NetworkError) return "Can't reach the server. Check your connection.";
  if (!(error instanceof ApiError)) return FALLBACK_MESSAGE;
  switch (error.code) {
    case 'RATE_LIMITED':
      return error.retryAfterSeconds === null
        ? 'Slow down — try again in a moment'
        : `Slow down — try again in ${error.retryAfterSeconds} s`;
    case 'EMAIL_NOT_VERIFIED':
      return 'Verify your email address for full access';
    default:
      return error.message;
  }
}

/**
 * The app's only way to show a toast: features call `notify`, never `sonner` directly.
 * The message doubles as the toast id, so an identical message replaces the one on screen
 * instead of stacking.
 */
export const notify = Object.freeze({
  success(message: string): void {
    toast.success(message, { id: `success:${message}`, duration: SUCCESS_TOAST_MS });
  },
  error(message: string): void {
    toast.error(message, { id: `error:${message}`, duration: ERROR_TOAST_MS });
  },
  /** An error toast for anything a request threw: `ApiError`, `NetworkError` or other. */
  fromApiError(error: unknown): void {
    notify.error(messageFor(error));
  },
});
