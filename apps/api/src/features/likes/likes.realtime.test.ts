import { faker } from '@faker-js/faker';
import { REALTIME_EVENTS } from '@odin/shared';
import request from 'supertest';
import { afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { authHeader } from '../../../test/auth.js';
import { createBlock, createLike, createPost, createUser } from '../../../test/factories.js';
import {
  collectEvents,
  connectAs,
  disconnectClients,
  nextEvent,
  startTestServer,
  subscribe,
  unsubscribe,
  type ClientSocket,
  type TestServer,
} from '../../../test/socket.js';
import { prisma } from '../../core/db.js';

const { POST_LIKE_COUNT } = REALTIME_EVENTS;

type Viewer = { id: string };

let testServer: TestServer;

function like(viewer: Viewer, postId: string) {
  return request(testServer.server).post(`/api/posts/${postId}/like`).set(authHeader(viewer));
}

function unlike(viewer: Viewer, postId: string) {
  return request(testServer.server).delete(`/api/posts/${postId}/like`).set(authHeader(viewer));
}

/** A connected socket of `user`, subscribed to `postIds`. */
async function subscribedSocket(user: Viewer, postIds: string[]): Promise<ClientSocket> {
  const socket = await connectAs(testServer.url, user);
  await subscribe(socket, postIds);
  return socket;
}

beforeAll(() => {
  faker.seed(4014);
});

beforeEach(async () => {
  testServer = await startTestServer();
});

afterEach(async () => {
  disconnectClients();
  await testServer.close();
  vi.restoreAllMocks();
});

describe('post:like_count', () => {
  test('a like sends the new count to every subscriber', async () => {
    const [author, liker, watcher] = await Promise.all([createUser(), createUser(), createUser()]);
    const post = await createPost(author.id);
    const sockets = await Promise.all(
      [author, watcher].map((user) => subscribedSocket(user, [post.id])),
    );
    const events = sockets.map((socket) => nextEvent(socket, POST_LIKE_COUNT));

    const res = await like(liker, post.id);

    expect(res.status).toBe(200);
    const expected = { postId: post.id, likeCount: 1 };
    await expect(Promise.all(events)).resolves.toEqual([expected, expected]);
  });

  test('an unlike sends the new count', async () => {
    const [author, liker] = await Promise.all([createUser(), createUser()]);
    const post = await createPost(author.id);
    await createLike(liker.id, post.id);
    const socket = await subscribedSocket(author, [post.id]);
    const event = nextEvent(socket, POST_LIKE_COUNT);

    const res = await unlike(liker, post.id);

    expect(res.status).toBe(200);
    await expect(event).resolves.toEqual({ postId: post.id, likeCount: 0 });
  });

  test('repeating a like or an unlike sends nothing', async () => {
    const [author, liker, other] = await Promise.all([createUser(), createUser(), createUser()]);
    const post = await createPost(author.id);
    await createLike(liker.id, post.id);
    const socket = await subscribedSocket(author, [post.id]);
    const received = collectEvents(socket, POST_LIKE_COUNT);

    await like(liker, post.id);
    await unlike(other, post.id);
    const marker = nextEvent(socket, POST_LIKE_COUNT);
    await like(other, post.id);
    await marker;

    expect(received).toEqual([{ postId: post.id, likeCount: 2 }]);
  });

  test('only subscribers of that post receive it', async () => {
    const [author, liker, watcher] = await Promise.all([createUser(), createUser(), createUser()]);
    const [post, otherPost] = await Promise.all([createPost(author.id), createPost(author.id)]);
    const leaver = await subscribedSocket(watcher, [post.id, otherPost.id]);
    const elsewhere = await subscribedSocket(author, [otherPost.id]);
    await unsubscribe(leaver, [post.id]);
    const leaverEvents = collectEvents(leaver, POST_LIKE_COUNT);
    const elsewhereEvents = collectEvents(elsewhere, POST_LIKE_COUNT);

    await like(liker, post.id);
    const markers = [leaver, elsewhere].map((socket) => nextEvent(socket, POST_LIKE_COUNT));
    await like(liker, otherPost.id);
    await Promise.all(markers);

    const otherCount = { postId: otherPost.id, likeCount: 1 };
    expect(leaverEvents).toEqual([otherCount]);
    expect(elsewhereEvents).toEqual([otherCount]);
  });

  test('each subscriber gets the count as they see it', async () => {
    const [author, blockedLiker, blocker, watcher, liker] = await Promise.all([
      createUser(),
      createUser(),
      createUser(),
      createUser(),
      createUser(),
    ]);
    const post = await createPost(author.id);
    await createLike(blockedLiker.id, post.id);
    await createBlock(blocker.id, blockedLiker.id);
    const blockerSocket = await subscribedSocket(blocker, [post.id]);
    const watcherSocket = await subscribedSocket(watcher, [post.id]);
    const blockerEvent = nextEvent(blockerSocket, POST_LIKE_COUNT);
    const watcherEvent = nextEvent(watcherSocket, POST_LIKE_COUNT);

    await like(liker, post.id);

    await expect(blockerEvent).resolves.toEqual({ postId: post.id, likeCount: 1 });
    await expect(watcherEvent).resolves.toEqual({ postId: post.id, likeCount: 2 });
  });

  test('a subscriber who can no longer see the post receives nothing', async () => {
    const [author, liker, watcher] = await Promise.all([createUser(), createUser(), createUser()]);
    const [post, otherPost] = await Promise.all([createPost(author.id), createPost(liker.id)]);
    const socket = await subscribedSocket(watcher, [post.id, otherPost.id]);
    await createBlock(author.id, watcher.id);
    const received = collectEvents(socket, POST_LIKE_COUNT);

    await like(liker, post.id);
    const marker = nextEvent(socket, POST_LIKE_COUNT);
    await like(liker, otherPost.id);
    await marker;

    expect(received).toEqual([{ postId: otherPost.id, likeCount: 1 }]);
  });

  test('a failed push is logged and the like still succeeds', async () => {
    const [author, liker] = await Promise.all([createUser(), createUser()]);
    const post = await createPost(author.id);
    await subscribedSocket(author, [post.id]);
    const findFirst = prisma.post.findFirst.bind(prisma.post);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    // The first lookup checks the post can be liked; the second builds the subscriber's count.
    vi.spyOn(prisma.post, 'findFirst')
      .mockImplementationOnce(findFirst)
      .mockRejectedValueOnce(new Error('connection lost'));

    const res = await like(liker, post.id);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ likeCount: 1, likedByMe: true });
    expect(console.error).toHaveBeenCalled();
  });
});
