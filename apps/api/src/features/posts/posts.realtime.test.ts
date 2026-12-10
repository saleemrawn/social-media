import { faker } from '@faker-js/faker';
import { REALTIME_EVENTS, type PostDTO } from '@odin/shared';
import request from 'supertest';
import { afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { authHeader } from '../../../test/auth.js';
import {
  createFollow,
  createFollowRequest,
  createPost,
  createUser,
} from '../../../test/factories.js';
import {
  collectEvents,
  connectAs,
  disconnectClients,
  nextEvent,
  startTestServer,
  type ClientSocket,
  type TestServer,
} from '../../../test/socket.js';
import { emitToUser } from '../../core/realtime/index.js';
import { prisma } from '../../core/db.js';

const { FEED_NEW_POST } = REALTIME_EVENTS;

type Viewer = { id: string };

let testServer: TestServer;

function writePost(viewer: Viewer, body: { content: string; parentId?: string }) {
  return request(testServer.server).post('/api/posts').set(authHeader(viewer)).send(body);
}

/**
 * Asserts `socket` (of `user`) received no `feed:new_post` so far: a marker sent to the user
 * afterwards must be the first one collected.
 */
async function expectNoFeedEvent(socket: ClientSocket, user: Viewer): Promise<void> {
  const received = collectEvents(socket, FEED_NEW_POST);
  const marker = { postId: 'marker', authorId: 'marker' };
  const arrived = nextEvent(socket, FEED_NEW_POST);
  emitToUser(user.id, FEED_NEW_POST, marker);
  await arrived;
  expect(received).toEqual([marker]);
}

beforeAll(() => {
  faker.seed(4013);
});

beforeEach(async () => {
  testServer = await startTestServer();
});

afterEach(async () => {
  disconnectClients();
  await testServer.close();
  vi.restoreAllMocks();
});

describe('feed:new_post', () => {
  test('a top-level post reaches every socket of each follower', async () => {
    const [author, follower1, follower2] = await Promise.all([
      createUser(),
      createUser(),
      createUser(),
    ]);
    await Promise.all([
      createFollow(follower1.id, author.id),
      createFollow(follower2.id, author.id),
    ]);
    const tab1 = await connectAs(testServer.url, follower1);
    const tab2 = await connectAs(testServer.url, follower1);
    const other = await connectAs(testServer.url, follower2);
    const events = [tab1, tab2, other].map((socket) => nextEvent(socket, FEED_NEW_POST));

    const res = await writePost(author, { content: 'hello' });

    expect(res.status).toBe(201);
    const { id } = res.body as PostDTO;
    const expected = { postId: id, authorId: author.id };
    await expect(Promise.all(events)).resolves.toEqual([expected, expected, expected]);
  });

  test('a private account’s post reaches its accepted followers', async () => {
    const [author, follower] = await Promise.all([createUser({ isPrivate: true }), createUser()]);
    await createFollow(follower.id, author.id);
    const socket = await connectAs(testServer.url, follower);
    const event = nextEvent(socket, FEED_NEW_POST);

    const res = await writePost(author, { content: 'hello' });

    await expect(event).resolves.toEqual({ postId: (res.body as PostDTO).id, authorId: author.id });
  });

  test('the author, non-followers and pending requesters receive nothing', async () => {
    const [author, stranger, requester] = await Promise.all([
      createUser({ isPrivate: true }),
      createUser(),
      createUser(),
    ]);
    await createFollowRequest(requester.id, author.id);
    const [authorSocket, strangerSocket, requesterSocket] = await Promise.all([
      connectAs(testServer.url, author),
      connectAs(testServer.url, stranger),
      connectAs(testServer.url, requester),
    ]);

    const res = await writePost(author, { content: 'hello' });

    expect(res.status).toBe(201);
    await expectNoFeedEvent(authorSocket, author);
    await expectNoFeedEvent(strangerSocket, stranger);
    await expectNoFeedEvent(requesterSocket, requester);
  });

  test('a reply sends nothing to followers', async () => {
    const [author, follower] = await Promise.all([createUser(), createUser()]);
    await createFollow(follower.id, author.id);
    const parent = await createPost(author.id);
    const socket = await connectAs(testServer.url, follower);

    const res = await writePost(author, { content: 'a reply', parentId: parent.id });

    expect(res.status).toBe(201);
    await expectNoFeedEvent(socket, follower);
  });

  test('a failed push is logged and the post is still created', async () => {
    const [author, follower] = await Promise.all([createUser(), createUser()]);
    await createFollow(follower.id, author.id);
    await connectAs(testServer.url, follower);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(prisma.follow, 'findMany').mockRejectedValueOnce(new Error('connection lost'));

    const res = await writePost(author, { content: 'hello' });

    expect(res.status).toBe(201);
    expect(console.error).toHaveBeenCalled();
    await expect(prisma.post.count({ where: { id: (res.body as PostDTO).id } })).resolves.toBe(1);
  });
});
