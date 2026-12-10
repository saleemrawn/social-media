import { toast } from 'sonner';
import { afterEach, describe, expect, test, vi } from 'vitest';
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
