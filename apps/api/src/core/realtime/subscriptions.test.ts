import { faker } from '@faker-js/faker';
import { POST_SUBSCRIPTIONS_MAX, REALTIME_EVENTS } from '@odin/shared';
import { afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import {
  createBlock,
  createFollow,
  createPost,
  createReply,
  createUser,
} from '../../../test/factories.js';
import {
  connectAs,
  disconnectClients,
  startTestServer,
  subscribe,
  unsubscribe,
  type ClientSocket,
  type TestServer,
} from '../../../test/socket.js';
import { prisma } from '../db.js';
import { postIdsIn, postRoom } from './rooms.js';
import { getRealtime } from './server.js';

const UNKNOWN_POST_ID = '00000000-0000-4000-8000-000000000000';

let testServer: TestServer;

/** The post ids whose rooms `socket` is in, as the server sees it. */
function subscribedPostIds(socket: ClientSocket): string[] {
  return postIdsIn(getRealtime()?.sockets.sockets.get(socket.id ?? '')?.rooms ?? []);
}

function validationError() {
  return { error: { code: 'VALIDATION_ERROR', message: expect.any(String) as string } };
}

/** `count` posts by `authorId`, in one insert. */
async function createPosts(authorId: string, count: number): Promise<string[]> {
  const ids = Array.from({ length: count }, () => faker.string.uuid());
  await prisma.post.createMany({ data: ids.map((id) => ({ id, authorId, content: 'post' })) });
  return ids;
}

beforeAll(() => {
  faker.seed(4012);
});

beforeEach(async () => {
  testServer = await startTestServer();
});

afterEach(async () => {
  disconnectClients();
  await testServer.close();
  vi.restoreAllMocks();
});

describe('post:subscribe', () => {
  test('joins the rooms of visible posts and acknowledges them', async () => {
    const [viewer, author] = await Promise.all([createUser(), createUser()]);
    const post = await createPost(author.id);
    const reply = await createReply(post, author.id);
    const socket = await connectAs(testServer.url, viewer);

    const ack = await subscribe(socket, [post.id, reply.id]);

    expect(ack).toEqual({ postIds: expect.arrayContaining([post.id, reply.id]) as string[] });
    expect(subscribedPostIds(socket).sort()).toEqual([post.id, reply.id].sort());
    expect(postRoom(post.id)).toBe(`post:${post.id}`);
  });

  test('joins posts on private accounts the viewer owns or follows', async () => {
    const [viewer, followed] = await Promise.all([
      createUser({ isPrivate: true }),
      createUser({ isPrivate: true }),
    ]);
    await createFollow(viewer.id, followed.id);
    const [own, theirs] = await Promise.all([createPost(viewer.id), createPost(followed.id)]);
    const socket = await connectAs(testServer.url, viewer);

    const ack = await subscribe(socket, [own.id, theirs.id]);

    expect(ack).toEqual({ postIds: expect.arrayContaining([own.id, theirs.id]) as string[] });
  });

  test('skips posts the viewer cannot see, and unknown ids', async () => {
    const [viewer, visible, privateUser, blocker, blocked, deactivated] = await Promise.all([
      createUser(),
      createUser(),
      createUser({ isPrivate: true }),
      createUser(),
      createUser(),
      createUser({ deactivatedAt: new Date() }),
    ]);
    await Promise.all([createBlock(blocker.id, viewer.id), createBlock(viewer.id, blocked.id)]);
    const [shown, deleted, hiddenPrivate, byBlocker, byBlocked, byDeactivated] = await Promise.all([
      createPost(visible.id),
      createPost(visible.id, { deletedAt: new Date() }),
      createPost(privateUser.id),
      createPost(blocker.id),
      createPost(blocked.id),
      createPost(deactivated.id),
    ]);
    const socket = await connectAs(testServer.url, viewer);

    const ack = await subscribe(socket, [
      shown.id,
      deleted.id,
      hiddenPrivate.id,
      byBlocker.id,
      byBlocked.id,
      byDeactivated.id,
      UNKNOWN_POST_ID,
    ]);

    expect(ack).toEqual({ postIds: [shown.id] });
    expect(subscribedPostIds(socket)).toEqual([shown.id]);
  });

  test.each([
    ['no payload', undefined],
    ['an empty list', { postIds: [] }],
    ['an id that is not a UUID', { postIds: ['not-a-uuid'] }],
    ['too many ids', { postIds: Array.from({ length: 101 }, () => UNKNOWN_POST_ID) }],
  ])('refuses %s with VALIDATION_ERROR', async (_label, payload) => {
    const viewer = await createUser();
    const socket = await connectAs(testServer.url, viewer);

    const ack: unknown = await socket
      .timeout(2000)
      .emitWithAck(REALTIME_EVENTS.POST_SUBSCRIBE, payload as never);

    expect(ack).toEqual(validationError());
  });

  test(`refuses a request that would go past ${POST_SUBSCRIPTIONS_MAX} posts, joining none`, async () => {
    const viewer = await createUser();
    const ids = await createPosts(viewer.id, POST_SUBSCRIPTIONS_MAX + 10);
    const first = ids.slice(0, 60);
    const second = ids.slice(60, 110);
    const socket = await connectAs(testServer.url, viewer);
    await subscribe(socket, first);

    const ack = await subscribe(socket, second);

    expect(ack).toEqual(validationError());
    expect(subscribedPostIds(socket)).toHaveLength(first.length);
  });

  test('counts posts already subscribed only once towards the cap', async () => {
    const viewer = await createUser();
    const ids = await createPosts(viewer.id, POST_SUBSCRIPTIONS_MAX);
    const socket = await connectAs(testServer.url, viewer);
    await subscribe(socket, ids.slice(0, 60));

    const ack = await subscribe(socket, ids.slice(20, POST_SUBSCRIPTIONS_MAX));

    expect(ack).toEqual({ postIds: expect.any(Array) as string[] });
    expect(subscribedPostIds(socket)).toHaveLength(POST_SUBSCRIPTIONS_MAX);
  });

  test('works without an acknowledgement callback', async () => {
    const viewer = await createUser();
    const post = await createPost(viewer.id);
    const socket = await connectAs(testServer.url, viewer);
    const untyped = socket as unknown as { emit: (event: string, payload: unknown) => void };

    untyped.emit(REALTIME_EVENTS.POST_SUBSCRIBE, { postIds: [post.id] });

    // With no ack there is nothing to await: handlers run concurrently, so poll the server side.
    await vi.waitFor(() => {
      expect(subscribedPostIds(socket)).toEqual([post.id]);
    });
  });

  test('acknowledges INTERNAL_ERROR and logs when the lookup fails', async () => {
    const viewer = await createUser();
    const post = await createPost(viewer.id);
    const socket = await connectAs(testServer.url, viewer);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(prisma.post, 'findMany').mockRejectedValueOnce(new Error('connection lost'));

    const ack = await subscribe(socket, [post.id]);

    expect(ack).toEqual({
      error: { code: 'INTERNAL_ERROR', message: expect.any(String) as string },
    });
    expect(subscribedPostIds(socket)).toEqual([]);
    expect(console.error).toHaveBeenCalled();
  });
});

describe('post:unsubscribe', () => {
  test('leaves the rooms and acknowledges the ids', async () => {
    const viewer = await createUser();
    const [kept, dropped] = await Promise.all([createPost(viewer.id), createPost(viewer.id)]);
    const socket = await connectAs(testServer.url, viewer);
    await subscribe(socket, [kept.id, dropped.id]);

    const ack = await unsubscribe(socket, [dropped.id, UNKNOWN_POST_ID]);

    expect(ack).toEqual({ postIds: [dropped.id, UNKNOWN_POST_ID] });
    expect(subscribedPostIds(socket)).toEqual([kept.id]);
  });

  test('frees room under the cap', async () => {
    const viewer = await createUser();
    const ids = await createPosts(viewer.id, POST_SUBSCRIPTIONS_MAX + 1);
    const socket = await connectAs(testServer.url, viewer);
    await subscribe(socket, ids.slice(0, POST_SUBSCRIPTIONS_MAX));
    await unsubscribe(socket, ids.slice(0, 1));

    const ack = await subscribe(socket, ids.slice(POST_SUBSCRIPTIONS_MAX));

    expect(ack).toEqual({ postIds: ids.slice(POST_SUBSCRIPTIONS_MAX) });
  });

  test('refuses a malformed payload with VALIDATION_ERROR', async () => {
    const viewer = await createUser();
    const socket = await connectAs(testServer.url, viewer);

    const ack = await unsubscribe(socket, ['not-a-uuid']);

    expect(ack).toEqual(validationError());
  });
});
