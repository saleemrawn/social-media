import { act, renderHook, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import type { ReactNode } from 'react';
import { describe, expect, test } from 'vitest';
import type { FollowResponse, Relationship } from '@odin/shared';
import { Providers } from '@/app/Providers';
import { setSession } from '@/shared/api';
import { anAuthResponse } from '@/test/fixtures';
import { apiError, server } from '@/test/server';
import { useFollow } from './useFollow';
import type { FollowTarget } from './useFollow';

const NO_RELATIONSHIP: Relationship = {
  following: false,
  followedBy: false,
  requested: false,
  blocking: false,
};

function aTarget(overrides: Partial<FollowTarget> = {}): FollowTarget {
  return {
    username: 'bob',
    isPrivate: false,
    relationship: NO_RELATIONSHIP,
    followerCount: 10,
    ...overrides,
  };
}

function wrapper({ children }: { children: ReactNode }) {
  return <Providers>{children}</Providers>;
}

function renderFollow(target: FollowTarget) {
  setSession(anAuthResponse());
  return renderHook(() => useFollow(target), { wrapper });
}

/** A follow endpoint answering `state`, held until `release` is called. */
function heldFollow(state: FollowResponse['state']) {
  let release = () => {};
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  server.use(
    http.post('/api/users/bob/follow', async () => {
      await released;
      return HttpResponse.json<FollowResponse>({ state });
    }),
  );
  return { release };
}

describe('useFollow', () => {
  test('starts from the relationship and follower count', () => {
    const { result } = renderFollow(
      aTarget({ relationship: { ...NO_RELATIONSHIP, requested: true }, followerCount: 3 }),
    );

    expect(result.current.status).toBe('requested');
    expect(result.current.followerCount).toBe(3);
  });

  test('follows a public account at once, adding the viewer to its followers', async () => {
    const follow = heldFollow('following');
    const { result } = renderFollow(aTarget());

    act(() => void result.current.toggle());
    expect(result.current.status).toBe('following');
    expect(result.current.followerCount).toBe(11);

    follow.release();
    await waitFor(() => expect(result.current.status).toBe('following'));
    expect(result.current.followerCount).toBe(11);
  });

  test('requests to follow a private account without counting a follower', async () => {
    const follow = heldFollow('requested');
    const { result } = renderFollow(aTarget({ isPrivate: true }));

    act(() => void result.current.toggle());
    expect(result.current.status).toBe('requested');
    expect(result.current.followerCount).toBe(10);

    follow.release();
    await waitFor(() => expect(result.current.status).toBe('requested'));
    expect(result.current.followerCount).toBe(10);
  });

  test("takes the server's answer when the account went private meanwhile", async () => {
    const follow = heldFollow('requested');
    const { result } = renderFollow(aTarget());

    act(() => void result.current.toggle());
    expect(result.current.status).toBe('following');
    follow.release();

    await waitFor(() => expect(result.current.status).toBe('requested'));
    expect(result.current.followerCount).toBe(10);
  });

  test('unfollows, removing the viewer from the followers', async () => {
    server.use(http.delete('/api/users/bob/follow', () => new HttpResponse(null, { status: 204 })));
    const { result } = renderFollow(
      aTarget({ relationship: { ...NO_RELATIONSHIP, following: true } }),
    );

    await act(() => result.current.toggle());

    expect(result.current.status).toBe('none');
    expect(result.current.followerCount).toBe(9);
  });

  test('cancels a pending request', async () => {
    let wasCalled = false;
    server.use(
      http.delete('/api/users/bob/follow', () => {
        wasCalled = true;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const { result } = renderFollow(
      aTarget({ relationship: { ...NO_RELATIONSHIP, requested: true } }),
    );

    await act(() => result.current.toggle());

    expect(wasCalled).toBe(true);
    expect(result.current.status).toBe('none');
    expect(result.current.followerCount).toBe(10);
  });

  test('rolls back and shows a toast when following fails', async () => {
    server.use(
      http.post('/api/users/bob/follow', () =>
        apiError(403, 'EMAIL_NOT_VERIFIED', 'Verify your email first'),
      ),
    );
    const { result } = renderFollow(aTarget());

    await act(() => result.current.toggle());

    expect(result.current.status).toBe('none');
    expect(result.current.followerCount).toBe(10);
    expect(await screen.findByText('Verify your email address for full access')).toBeVisible();
  });

  test('rolls back and shows a toast when unfollowing fails', async () => {
    server.use(
      http.delete('/api/users/bob/follow', () => apiError(500, 'INTERNAL_ERROR', 'Server broke')),
    );
    const { result } = renderFollow(
      aTarget({ relationship: { ...NO_RELATIONSHIP, following: true } }),
    );

    await act(() => result.current.toggle());

    expect(result.current.status).toBe('following');
    expect(result.current.followerCount).toBe(10);
    expect(await screen.findByText('Server broke')).toBeVisible();
  });

  test('ignores a second toggle while a request is in flight', async () => {
    let calls = 0;
    let release = () => {};
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.post('/api/users/bob/follow', async () => {
        calls += 1;
        await released;
        return HttpResponse.json<FollowResponse>({ state: 'following' });
      }),
    );
    const { result } = renderFollow(aTarget());

    act(() => void result.current.toggle());
    act(() => void result.current.toggle());
    release();

    await waitFor(() => expect(calls).toBe(1));
    expect(result.current.status).toBe('following');
    expect(result.current.followerCount).toBe(11);
  });
  test('clears a follow locally, removing the viewer from the followers', () => {
    const { result } = renderFollow(
      aTarget({ relationship: { ...NO_RELATIONSHIP, following: true } }),
    );

    act(() => result.current.clear());

    expect(result.current.status).toBe('none');
    expect(result.current.followerCount).toBe(9);
  });

  test('clears a pending request locally without changing the follower count', () => {
    const { result } = renderFollow(
      aTarget({ relationship: { ...NO_RELATIONSHIP, requested: true } }),
    );

    act(() => result.current.clear());

    expect(result.current.status).toBe('none');
    expect(result.current.followerCount).toBe(10);
  });
});
