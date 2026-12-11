import { act, renderHook, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import type { ReactNode } from 'react';
import { describe, expect, test } from 'vitest';
import type { LikeResponse } from '@odin/shared';
import { Providers } from '@/app/Providers';
import { setSession } from '@/shared/api';
import { serverConnect, serverPush, subscribedPostIds } from '@/test/fakeSocket';
import { anAuthResponse } from '@/test/fixtures';
import { apiError, server } from '@/test/server';
import { useLike } from './useLike';
import type { LikeTarget } from './useLike';

const LIKE_PATH = '/api/posts/p1/like';

function aTarget(overrides: Partial<LikeTarget> = {}): LikeTarget {
  return { id: 'p1', likeCount: 5, likedByMe: false, ...overrides };
}

function wrapper({ children }: { children: ReactNode }) {
  return <Providers>{children}</Providers>;
}

function renderLike(target: LikeTarget) {
  setSession(anAuthResponse());
  return renderHook(() => useLike(target), { wrapper });
}

/** A like endpoint (POST or DELETE) answering `body`, held until `release` is called. */
function heldLike(method: 'post' | 'delete', body: LikeResponse) {
  let release = () => {};
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  let calls = 0;
  server.use(
    http[method](LIKE_PATH, async () => {
      calls += 1;
      await released;
      return HttpResponse.json<LikeResponse>(body);
    }),
  );
  return { release, calls: () => calls };
}

describe('useLike', () => {
  test('starts from the post', () => {
    const { result } = renderLike(aTarget({ likeCount: 3, likedByMe: true }));

    expect(result.current.likeCount).toBe(3);
    expect(result.current.likedByMe).toBe(true);
  });

  test('likes at once, adding one to the count', async () => {
    const like = heldLike('post', { likeCount: 6, likedByMe: true });
    const { result } = renderLike(aTarget());

    act(() => void result.current.toggle());
    expect(result.current.likedByMe).toBe(true);
    expect(result.current.likeCount).toBe(6);

    like.release();
    await waitFor(() => expect(like.calls()).toBe(1));
    expect(result.current.likedByMe).toBe(true);
    expect(result.current.likeCount).toBe(6);
  });

  test('unlikes at once, taking one from the count', async () => {
    const unlike = heldLike('delete', { likeCount: 4, likedByMe: false });
    const { result } = renderLike(aTarget({ likedByMe: true }));

    act(() => void result.current.toggle());
    expect(result.current.likedByMe).toBe(false);
    expect(result.current.likeCount).toBe(4);

    unlike.release();
    await waitFor(() => expect(unlike.calls()).toBe(1));
    expect(result.current.likedByMe).toBe(false);
  });

  test("takes the server's count, which others' likes may have moved", async () => {
    server.use(
      http.post(LIKE_PATH, () =>
        HttpResponse.json<LikeResponse>({ likeCount: 9, likedByMe: true }),
      ),
    );
    const { result } = renderLike(aTarget());

    await act(() => result.current.toggle());

    expect(result.current.likeCount).toBe(9);
    expect(result.current.likedByMe).toBe(true);
  });

  test('rolls back and shows a toast when an unverified user likes', async () => {
    server.use(
      http.post(LIKE_PATH, () => apiError(403, 'EMAIL_NOT_VERIFIED', 'Verify your email first')),
    );
    const { result } = renderLike(aTarget());

    await act(() => result.current.toggle());

    expect(result.current.likedByMe).toBe(false);
    expect(result.current.likeCount).toBe(5);
    expect(await screen.findByText('Verify your email address for full access')).toBeVisible();
  });

  test('rolls back and shows a toast when the post is gone', async () => {
    server.use(http.delete(LIKE_PATH, () => apiError(404, 'NOT_FOUND', 'Post not found')));
    const { result } = renderLike(aTarget({ likedByMe: true }));

    await act(() => result.current.toggle());

    expect(result.current.likedByMe).toBe(true);
    expect(result.current.likeCount).toBe(5);
    expect(await screen.findByText('Post not found')).toBeVisible();
  });

  test('ignores a second toggle while a request is in flight', async () => {
    const like = heldLike('post', { likeCount: 6, likedByMe: true });
    const { result } = renderLike(aTarget());

    act(() => void result.current.toggle());
    act(() => void result.current.toggle());
    like.release();

    await waitFor(() => expect(like.calls()).toBe(1));
    expect(result.current.likedByMe).toBe(true);
    expect(result.current.likeCount).toBe(6);
  });

  test('subscribes the post once the socket connects', () => {
    renderLike(aTarget());

    serverConnect();

    expect(subscribedPostIds()).toEqual(['p1']);
  });

  test("takes a pushed like count for the post, keeping the viewer's like", () => {
    const { result } = renderLike(aTarget({ likeCount: 5, likedByMe: true }));
    serverConnect();

    serverPush('post:like_count', { postId: 'p1', likeCount: 8 });

    expect(result.current.likeCount).toBe(8);
    expect(result.current.likedByMe).toBe(true);
  });

  test('ignores a pushed like count for another post', () => {
    const { result } = renderLike(aTarget());
    serverConnect();

    serverPush('post:like_count', { postId: 'p2', likeCount: 8 });

    expect(result.current.likeCount).toBe(5);
  });
});
