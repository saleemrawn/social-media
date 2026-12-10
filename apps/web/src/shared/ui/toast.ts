import { toast } from 'sonner';

/** Spec section 11: about 3 s for success and about 5 s for errors. */
export const SUCCESS_TOAST_MS = 3000;
export const ERROR_TOAST_MS = 5000;

/**
 * The app's only way to show a toast: features call `notify`, never `sonner` directly.
 * The message doubles as the toast id, so an identical message replaces the one on screen
 * instead of stacking. (`fromApiError` arrives with the API client in B2.)
 */
export const notify = Object.freeze({
  success(message: string): void {
    toast.success(message, { id: `success:${message}`, duration: SUCCESS_TOAST_MS });
  },
  error(message: string): void {
    toast.error(message, { id: `error:${message}`, duration: ERROR_TOAST_MS });
  },
});
