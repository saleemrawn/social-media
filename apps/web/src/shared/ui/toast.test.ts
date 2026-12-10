import { toast } from 'sonner';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { ApiError, NetworkError } from '@/shared/api/errors';
import { ERROR_TOAST_MS, notify, SUCCESS_TOAST_MS } from './toast';

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

afterEach(() => {
  vi.clearAllMocks();
});

describe('notify', () => {
  test('shows a success toast for about 3 s, keyed by its message', () => {
    notify.success('Post published');

    expect(toast.success).toHaveBeenCalledWith('Post published', {
      id: 'success:Post published',
      duration: SUCCESS_TOAST_MS,
    });
  });

  test('shows an error toast for about 5 s, keyed by its message', () => {
    notify.error('Something went wrong');

    expect(toast.error).toHaveBeenCalledWith('Something went wrong', {
      id: 'error:Something went wrong',
      duration: ERROR_TOAST_MS,
    });
  });
});

describe('notify.fromApiError', () => {
  test.each([
    [
      'a rate limit, with the wait from Retry-After',
      new ApiError(429, 'RATE_LIMITED', 'Too many requests', undefined, 12),
      'Slow down — try again in 12 s',
    ],
    [
      'a rate limit without Retry-After',
      new ApiError(429, 'RATE_LIMITED', 'Too many requests'),
      'Slow down — try again in a moment',
    ],
    [
      'an unverified email',
      new ApiError(403, 'EMAIL_NOT_VERIFIED', 'Email not verified'),
      'Verify your email address for full access',
    ],
    [
      'a network failure',
      new NetworkError(new TypeError('Failed to fetch')),
      "Can't reach the server. Check your connection.",
    ],
    [
      'any other API error, by its message',
      new ApiError(404, 'NOT_FOUND', 'Post not found'),
      'Post not found',
    ],
    ['anything else', new Error('boom'), 'Something went wrong. Please try again.'],
  ])('shows an error toast for %s', (_label, error, message) => {
    notify.fromApiError(error);

    expect(toast.error).toHaveBeenCalledWith(message, {
      id: `error:${message}`,
      duration: ERROR_TOAST_MS,
    });
  });
});
