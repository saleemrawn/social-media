import { act, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { ApiError, NetworkError, refreshSession, setSession } from '@/shared/api';
import type * as SharedApi from '@/shared/api';
import {
  connectionLost,
  emitsOf,
  latestSocket,
  serverConnect,
  serverDisconnect,
  serverPush,
  serverRefuse,
  sockets,
  subscribedPostIds,
} from '@/test/fakeSocket';
import { anAuthResponse } from '@/test/fixtures';
import { SOCKET_RETRY_DELAY_MS, SocketProvider } from './SocketProvider';
import { usePostSubscription } from './usePostSubscription';
import { useSocketConnect, useSocketEvent } from './useSocketEvent';

vi.mock('@/shared/api', async (importOriginal) => ({
  ...(await importOriginal<typeof SharedApi>()),
  refreshSession: vi.fn(),
}));

const FIRST = anAuthResponse({ accessToken: 'access-token-1' });
const SECOND = anAuthResponse({ accessToken: 'access-token-2' });

/** `refreshSession` succeeds with `session`, storing it as the real one does. */
function refreshTo(session: typeof SECOND) {
  vi.mocked(refreshSession).mockImplementation(() => {
    setSession(session);
    return Promise.resolve(session);
  });
}

/** `refreshSession` gets a 401, which signs the user out. */
function refreshSignsOut() {
  vi.mocked(refreshSession).mockImplementation(() => {
    setSession(null);
    return Promise.reject(new ApiError(401, 'UNAUTHORIZED', 'Not signed in'));
  });
}

/** Shows the last unread count pushed and how many times the socket connected. */
function Probe() {
  const [count, setCount] = useState<number | null>(null);
  const [connects, setConnects] = useState(0);
  useSocketEvent('notification:unread_count', (event) => setCount(event.count));
  useSocketConnect(() => setConnects((current) => current + 1));
  return (
    <p>
      count {count ?? 'none'}, connects {connects}
    </p>
  );
}

function renderProvider(session: typeof FIRST | null = FIRST) {
  setSession(session);
  return render(
    <SocketProvider>
      <Probe />
    </SocketProvider>,
  );
}

/** Lets the promise callbacks of a settled `refreshSession` run. */
async function settle() {
  await act(async () => {});
}

afterEach(() => {
  vi.useRealTimers();
  vi.mocked(refreshSession).mockReset();
});

describe('SocketProvider', () => {
  test('opens no socket while signed out', () => {
    renderProvider(null);

    expect(sockets()).toHaveLength(0);
  });

  test('connects with the access token once signed in', () => {
    renderProvider(null);

    act(() => setSession(FIRST));

    expect(sockets()).toHaveLength(1);
    expect(latestSocket().auth).toEqual({ token: 'access-token-1' });
  });

  test('reconnects with the new token when the session is refreshed', () => {
    renderProvider();
    const first = latestSocket();

    act(() => setSession(SECOND));

    expect(first.isClosedByClient).toBe(true);
    expect(sockets()).toHaveLength(2);
    expect(latestSocket().auth).toEqual({ token: 'access-token-2' });
  });

  test('closes the socket on sign-out', () => {
    renderProvider();

    act(() => setSession(null));

    expect(latestSocket().isClosedByClient).toBe(true);
    expect(sockets()).toHaveLength(1);
  });

  test('closes the socket when it unmounts', () => {
    const { unmount } = renderProvider();

    unmount();

    expect(latestSocket().isClosedByClient).toBe(true);
  });

  test('delivers server events to useSocketEvent once connected, and stops after unmount', () => {
    const { unmount } = renderProvider();
    serverConnect();

    serverPush('notification:unread_count', { count: 4 });

    expect(screen.getByText(/count 4/)).toBeInTheDocument();
    unmount();
    expect(latestSocket().listenerCount('notification:unread_count')).toBe(0);
  });

  test('runs useSocketConnect on every connect, reconnects included', () => {
    renderProvider();
    expect(screen.getByText(/connects 0/)).toBeInTheDocument();

    serverConnect();
    connectionLost();
    serverConnect();

    expect(screen.getByText(/connects 2/)).toBeInTheDocument();
  });

  describe('a refused handshake', () => {
    test('refreshes the session on UNAUTHORIZED and reconnects with the new token', async () => {
      refreshTo(SECOND);
      renderProvider();

      serverRefuse('UNAUTHORIZED');
      await settle();

      expect(refreshSession).toHaveBeenCalledTimes(1);
      expect(latestSocket().auth).toEqual({ token: 'access-token-2' });
    });

    test('gives up when the refreshed token is refused too', async () => {
      refreshTo(SECOND);
      renderProvider();
      serverRefuse('UNAUTHORIZED');
      await settle();

      serverRefuse('UNAUTHORIZED');
      await settle();

      expect(refreshSession).toHaveBeenCalledTimes(1);
      expect(sockets()).toHaveLength(2);
    });

    test('closes the socket when the refresh signs the user out', async () => {
      refreshSignsOut();
      renderProvider();

      serverRefuse('UNAUTHORIZED');
      await settle();

      expect(latestSocket().isClosedByClient).toBe(true);
      expect(sockets()).toHaveLength(1);
    });

    test('stays disconnected when the refresh fails for another reason', async () => {
      vi.mocked(refreshSession).mockRejectedValue(new NetworkError(new TypeError('offline')));
      renderProvider();

      serverRefuse('UNAUTHORIZED');
      await settle();

      expect(sockets()).toHaveLength(1);
      expect(latestSocket().connectCalls).toBe(0);
    });

    test('retries any other refusal after a delay, without refreshing', () => {
      vi.useFakeTimers();
      renderProvider();

      serverRefuse('INTERNAL_ERROR');
      act(() => {
        vi.advanceTimersByTime(SOCKET_RETRY_DELAY_MS - 1);
      });
      expect(latestSocket().connectCalls).toBe(0);
      act(() => {
        vi.advanceTimersByTime(1);
      });

      expect(latestSocket().connectCalls).toBe(1);
      expect(refreshSession).not.toHaveBeenCalled();
    });

    test('drops a pending retry when the socket closes', () => {
      vi.useFakeTimers();
      const { unmount } = renderProvider();
      serverRefuse('INTERNAL_ERROR');

      unmount();
      act(() => {
        vi.advanceTimersByTime(SOCKET_RETRY_DELAY_MS);
      });

      expect(latestSocket().connectCalls).toBe(0);
    });

    test('leaves a transient failure to socket.io, which retries by itself', () => {
      renderProvider();

      act(() => {
        latestSocket().fire('connect_error', new Error('websocket error'));
      });

      expect(refreshSession).not.toHaveBeenCalled();
      expect(latestSocket().connectCalls).toBe(0);
    });
  });

  describe('a socket the server closes', () => {
    test('refreshes the session and reconnects with the new token', async () => {
      refreshTo(SECOND);
      renderProvider();
      serverConnect();

      serverDisconnect();
      await settle();

      expect(latestSocket().auth).toEqual({ token: 'access-token-2' });
    });

    test('closes the socket when the refresh signs the user out', async () => {
      refreshSignsOut();
      renderProvider();
      serverConnect();

      serverDisconnect();
      await settle();

      expect(sockets()).toHaveLength(1);
      expect(latestSocket().isClosedByClient).toBe(true);
      expect(latestSocket().connectCalls).toBe(0);
    });

    test('reconnects with the same token when the refresh fails for another reason', async () => {
      vi.mocked(refreshSession).mockRejectedValue(new NetworkError(new TypeError('offline')));
      renderProvider();
      serverConnect();

      serverDisconnect();
      await settle();

      expect(sockets()).toHaveLength(1);
      expect(latestSocket().connectCalls).toBe(1);
    });

    test('ignores a dropped connection, which socket.io retries by itself', () => {
      renderProvider();
      serverConnect();

      connectionLost();

      expect(refreshSession).not.toHaveBeenCalled();
      expect(latestSocket().connectCalls).toBe(0);
    });
  });
});

/** Holds `ids` subscribed while mounted, as a list of posts would. */
function PostsShown({ ids }: { ids: readonly string[] }) {
  usePostSubscription(ids);
  return null;
}

function renderPosts(ids: readonly string[]) {
  setSession(FIRST);
  return render(
    <SocketProvider>
      <PostsShown ids={ids} />
    </SocketProvider>,
  );
}

describe('SocketProvider post subscriptions', () => {
  test('subscribes the posts shown once the socket connects, not before', async () => {
    renderPosts(['p1', 'p2']);
    await settle();
    expect(latestSocket().emitted).toEqual([]);

    serverConnect();

    expect(subscribedPostIds()).toEqual(['p1', 'p2']);
  });

  test('subscribes them again when a lost connection comes back', async () => {
    renderPosts(['p1']);
    serverConnect();
    await settle();

    connectionLost();
    serverConnect();

    expect(emitsOf('post:subscribe').map(({ payload }) => payload.postIds)).toEqual([
      ['p1'],
      ['p1'],
    ]);
  });

  test("subscribes them on a refreshed token's new socket", async () => {
    renderPosts(['p1']);
    serverConnect();

    act(() => setSession(SECOND));
    serverConnect();
    await settle();

    expect(subscribedPostIds()).toEqual(['p1']);
    expect(latestSocket().auth).toEqual({ token: 'access-token-2' });
  });

  test('unsubscribes posts no longer shown, and changes nothing for a re-render', async () => {
    const { rerender } = renderPosts(['p1', 'p2']);
    serverConnect();

    rerender(
      <SocketProvider>
        <PostsShown ids={['p1', 'p2']} />
      </SocketProvider>,
    );
    await settle();
    expect(latestSocket().emitted).toHaveLength(1);

    rerender(
      <SocketProvider>
        <PostsShown ids={['p1']} />
      </SocketProvider>,
    );
    await settle();

    expect(subscribedPostIds()).toEqual(['p1']);
  });
});
