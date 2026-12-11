import { act, renderHook, waitFor } from '@testing-library/react';
import { StrictMode } from 'react';
import { describe, expect, test, vi } from 'vitest';
import { useResource } from './useResource';
import type { ResourceFetcher } from './useResource';

interface Thing {
  name: string;
}

/** A fetcher whose calls the test resolves or rejects by hand, in call order. */
function manualFetcher() {
  const calls: {
    signal: AbortSignal;
    resolve: (value: Thing) => void;
    reject: (error: unknown) => void;
  }[] = [];
  const fetch: ResourceFetcher<Thing> = (signal) =>
    new Promise((resolve, reject) => {
      calls.push({ signal, resolve, reject });
    });
  return { fetch, calls };
}

describe('useResource', () => {
  test('loads the resource on mount', async () => {
    const fetch = vi.fn<ResourceFetcher<Thing>>().mockResolvedValue({ name: 'one' });
    const { result } = renderHook(() => useResource(fetch));

    expect(result.current.status).toBe('loading');
    expect(result.current.data).toBeNull();
    await waitFor(() => expect(result.current.status).toBe('ready'));

    expect(fetch).toHaveBeenCalledWith(expect.any(AbortSignal));
    expect(result.current.data).toEqual({ name: 'one' });
    expect(result.current.error).toBeNull();
  });

  test('keeps the error of a failed load', async () => {
    const failure = new Error('boom');
    const fetch = vi.fn<ResourceFetcher<Thing>>().mockRejectedValue(failure);
    const { result } = renderHook(() => useResource(fetch));

    await waitFor(() => expect(result.current.status).toBe('error'));

    expect(result.current.error).toBe(failure);
    expect(result.current.data).toBeNull();
  });

  test('loads again on retry', async () => {
    const fetch = vi
      .fn<ResourceFetcher<Thing>>()
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValueOnce({ name: 'two' });
    const { result } = renderHook(() => useResource(fetch));
    await waitFor(() => expect(result.current.status).toBe('error'));

    act(() => result.current.retry());

    expect(result.current.status).toBe('loading');
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(result.current.data).toEqual({ name: 'two' });
    expect(result.current.error).toBeNull();
  });

  test('aborts the request on unmount and ignores its late response', async () => {
    const { fetch, calls } = manualFetcher();
    const { result, unmount } = renderHook(() => useResource(fetch));

    unmount();
    await act(async () => {
      calls[0]?.resolve({ name: 'late' });
      await Promise.resolve();
    });

    expect(calls[0]?.signal.aborted).toBe(true);
    expect(result.current.status).toBe('loading');
  });

  test("uses only the second request under StrictMode's double mount", async () => {
    const { fetch, calls } = manualFetcher();
    const { result } = renderHook(() => useResource(fetch), { wrapper: StrictMode });

    expect(calls).toHaveLength(2);
    await act(async () => {
      calls[0]?.resolve({ name: 'stale' });
      calls[1]?.resolve({ name: 'fresh' });
      await Promise.resolve();
    });

    expect(calls[0]?.signal.aborted).toBe(true);
    expect(result.current.data).toEqual({ name: 'fresh' });
  });

  test('ignores a failure that arrives after unmount', async () => {
    const { fetch, calls } = manualFetcher();
    const { result, unmount } = renderHook(() => useResource(fetch));

    unmount();
    await act(async () => {
      calls[0]?.reject(new Error('aborted'));
      await Promise.resolve();
    });

    expect(result.current.status).toBe('loading');
  });
});
