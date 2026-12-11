import { act, renderHook, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import type { ReactNode } from 'react';
import { describe, expect, test } from 'vitest';
import { Providers } from '@/app/Providers';
import { setSession } from '@/shared/api';
import { anAuthResponse } from '@/test/fixtures';
import { apiError, server } from '@/test/server';
import { useBlock } from './useBlock';

const BLOCK_PATH = '/api/users/bob/block';

function wrapper({ children }: { children: ReactNode }) {
  return <Providers>{children}</Providers>;
}

function renderBlock(username = 'bob') {
  setSession(anAuthResponse());
  return renderHook(() => useBlock(username), { wrapper });
}

const noContent = () => new HttpResponse(null, { status: 204 });

describe('useBlock', () => {
  test('blocks the user and resolves true', async () => {
    let wasCalled = false;
    server.use(
      http.post(BLOCK_PATH, () => {
        wasCalled = true;
        return noContent();
      }),
    );
    const { result } = renderBlock();

    let isBlocked = false;
    await act(async () => {
      isBlocked = await result.current.block();
    });

    expect(wasCalled).toBe(true);
    expect(isBlocked).toBe(true);
    expect(result.current.isPending).toBe(false);
  });

  test('unblocks the user and resolves true', async () => {
    let wasCalled = false;
    server.use(
      http.delete(BLOCK_PATH, () => {
        wasCalled = true;
        return noContent();
      }),
    );
    const { result } = renderBlock();

    let isUnblocked = false;
    await act(async () => {
      isUnblocked = await result.current.unblock();
    });

    expect(wasCalled).toBe(true);
    expect(isUnblocked).toBe(true);
  });

  test('escapes the username in the path', async () => {
    let path = '';
    server.use(
      http.post('/api/users/:username/block', ({ request }) => {
        path = new URL(request.url).pathname;
        return noContent();
      }),
    );
    const { result } = renderBlock('a b');

    await act(() => result.current.block());

    expect(path).toBe('/api/users/a%20b/block');
  });

  test('resolves false and shows a toast when the request fails', async () => {
    server.use(http.post(BLOCK_PATH, () => apiError(500, 'INTERNAL_ERROR', 'Server broke')));
    const { result } = renderBlock();

    let isBlocked = true;
    await act(async () => {
      isBlocked = await result.current.block();
    });

    expect(isBlocked).toBe(false);
    expect(result.current.isPending).toBe(false);
    expect(await screen.findByText('Server broke')).toBeVisible();
  });

  test('is pending while a request is in flight and ignores another call', async () => {
    let calls = 0;
    let release = () => {};
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.post(BLOCK_PATH, async () => {
        calls += 1;
        await released;
        return noContent();
      }),
    );
    const { result } = renderBlock();

    let first: Promise<boolean> = Promise.resolve(false);
    let second: Promise<boolean> = Promise.resolve(true);
    act(() => {
      first = result.current.block();
      second = result.current.block();
    });
    expect(result.current.isPending).toBe(true);
    expect(await second).toBe(false);

    release();
    expect(await first).toBe(true);
    await waitFor(() => expect(result.current.isPending).toBe(false));
    expect(calls).toBe(1);
  });
});
