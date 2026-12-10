import { faker } from '@faker-js/faker';
import { REALTIME_EVENTS } from '@odin/shared';
import jwt from 'jsonwebtoken';
import { afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { accessTokenFor } from '../../../test/auth.js';
import { createPost, createUser } from '../../../test/factories.js';
import {
  clientSocket,
  collectEvents,
  connect,
  connectAs,
  disconnectClients,
  disconnection,
  nextEvent,
  startTestServer,
  subscribe,
  type TestServer,
} from '../../../test/socket.js';
import { config } from '../config.js';
import { prisma } from '../db.js';
import {
  closeRealtime,
  disconnectUser,
  emitToPostSubscribers,
  emitToUser,
  isUserConnected,
  publishSafely,
} from './index.js';

const UNKNOWN_USER_ID = '00000000-0000-4000-8000-000000000000';
/** Over the 16 KB socket message cap, and far under socket.io's 1 MB default. */
const OVERSIZED_MESSAGE_CHARS = 32 * 1024;

let testServer: TestServer;

function unauthorized() {
  return {
    message: 'UNAUTHORIZED',
    data: { code: 'UNAUTHORIZED', message: expect.any(String) as string },
  };
}

beforeAll(() => {
  faker.seed(4010);
});

beforeEach(async () => {
  testServer = await startTestServer();
});

afterEach(async () => {
  disconnectClients();
  await testServer.close();
  vi.restoreAllMocks();
});

describe('handshake', () => {
  test('connects with a valid access token', async () => {
    const user = await createUser();

    const socket = await connectAs(testServer.url, user);

    expect(socket.connected).toBe(true);
  });

  test('accepts an unverified user (spec 5.10)', async () => {
    const user = await createUser({ emailVerifiedAt: null });

    const socket = await connectAs(testServer.url, user);

    expect(socket.connected).toBe(true);
  });

  test.each([
    ['no token', {}],
    ['a token that is not a string', { token: 42 }],
    ['a malformed token', { token: 'not-a-jwt' }],
  ])('refuses %s with UNAUTHORIZED', async (_label, auth) => {
    await expect(connect(clientSocket(testServer.url, auth))).rejects.toMatchObject(unauthorized());
  });

  test('refuses a token signed with another secret', async () => {
    const user = await createUser();
    const token = jwt.sign({ sub: user.id }, 'x'.repeat(40), { algorithm: 'HS256' });

    await expect(connect(clientSocket(testServer.url, { token }))).rejects.toMatchObject(
      unauthorized(),
    );
  });

  test('refuses an expired token', async () => {
    const user = await createUser();
    const token = jwt.sign({ sub: user.id }, config.jwtAccessSecret, {
      algorithm: 'HS256',
      expiresIn: -10,
    });

    await expect(connect(clientSocket(testServer.url, { token }))).rejects.toMatchObject(
      unauthorized(),
    );
  });

  test('refuses a token for an unknown user', async () => {
    const socket = clientSocket(testServer.url, { token: accessTokenFor(UNKNOWN_USER_ID) });

    await expect(connect(socket)).rejects.toMatchObject(unauthorized());
  });

  test('refuses a deactivated user', async () => {
    const user = await createUser({ deactivatedAt: new Date() });

    await expect(connectAs(testServer.url, user)).rejects.toMatchObject(unauthorized());
  });

  test('refuses with INTERNAL_ERROR when the user lookup fails', async () => {
    const user = await createUser();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(prisma.user, 'findFirst').mockRejectedValueOnce(new Error('connection lost'));

    await expect(connectAs(testServer.url, user)).rejects.toMatchObject({
      message: 'INTERNAL_ERROR',
      data: { code: 'INTERNAL_ERROR' },
    });
    expect(console.error).toHaveBeenCalled();
  });
});

describe('message size', () => {
  test('closes a connection that sends a message over the size cap', async () => {
    const socket = await connectAs(testServer.url, await createUser());
    const closed = disconnection(socket);

    // The server closes the connection before it could ever answer, so the ack is a no-op.
    const oversized = { postIds: ['x'.repeat(OVERSIZED_MESSAGE_CHARS)] };
    socket.emit(REALTIME_EVENTS.POST_SUBSCRIBE, oversized, () => undefined);

    await expect(closed).resolves.toBe('transport close');
  });
});

describe('user rooms', () => {
  test('emitToUser reaches every socket of that user and no one else', async () => {
    const [alice, bob] = await Promise.all([createUser(), createUser()]);
    const aliceTab1 = await connectAs(testServer.url, alice);
    const aliceTab2 = await connectAs(testServer.url, alice);
    const bobSocket = await connectAs(testServer.url, bob);
    const bobEvents = collectEvents(bobSocket, REALTIME_EVENTS.NOTIFICATION_UNREAD_COUNT);
    const tab1Event = nextEvent(aliceTab1, REALTIME_EVENTS.NOTIFICATION_UNREAD_COUNT);
    const tab2Event = nextEvent(aliceTab2, REALTIME_EVENTS.NOTIFICATION_UNREAD_COUNT);

    emitToUser(alice.id, REALTIME_EVENTS.NOTIFICATION_UNREAD_COUNT, { count: 3 });

    await expect(tab1Event).resolves.toEqual({ count: 3 });
    await expect(tab2Event).resolves.toEqual({ count: 3 });
    // Bob's only event is the one sent to him afterwards, so Alice's never reached him.
    const bobEvent = nextEvent(bobSocket, REALTIME_EVENTS.NOTIFICATION_UNREAD_COUNT);
    emitToUser(bob.id, REALTIME_EVENTS.NOTIFICATION_UNREAD_COUNT, { count: 1 });
    await bobEvent;
    expect(bobEvents).toEqual([{ count: 1 }]);
  });

  test('isUserConnected is true only while the user has a socket', async () => {
    const [alice, bob] = await Promise.all([createUser(), createUser()]);

    await connectAs(testServer.url, alice);

    expect(isUserConnected(alice.id)).toBe(true);
    expect(isUserConnected(bob.id)).toBe(false);
  });

  test('disconnectUser closes every socket of that user and no one else', async () => {
    const [alice, bob] = await Promise.all([createUser(), createUser()]);
    const aliceTab1 = await connectAs(testServer.url, alice);
    const aliceTab2 = await connectAs(testServer.url, alice);
    const bobSocket = await connectAs(testServer.url, bob);
    const tab1Closed = disconnection(aliceTab1);
    const tab2Closed = disconnection(aliceTab2);

    disconnectUser(alice.id);

    await expect(tab1Closed).resolves.toBe('io server disconnect');
    await expect(tab2Closed).resolves.toBe('io server disconnect');
    expect(isUserConnected(alice.id)).toBe(false);
    expect(bobSocket.connected).toBe(true);
    expect(isUserConnected(bob.id)).toBe(true);
  });

  test('emits are no-ops and nobody is connected once realtime is closed', async () => {
    const user = await createUser();
    await connectAs(testServer.url, user);

    await closeRealtime();

    expect(isUserConnected(user.id)).toBe(false);
    expect(() =>
      emitToUser(user.id, REALTIME_EVENTS.NOTIFICATION_UNREAD_COUNT, { count: 1 }),
    ).not.toThrow();
    expect(() => disconnectUser(user.id)).not.toThrow();
  });
});

describe('post rooms', () => {
  const { POST_LIKE_COUNT } = REALTIME_EVENTS;

  test('emitToPostSubscribers sends each subscribed user their own payload', async () => {
    const [alice, bob, carol] = await Promise.all([createUser(), createUser(), createUser()]);
    const post = await createPost(alice.id);
    const aliceTab1 = await connectAs(testServer.url, alice);
    const aliceTab2 = await connectAs(testServer.url, alice);
    const bobSocket = await connectAs(testServer.url, bob);
    const carolSocket = await connectAs(testServer.url, carol);
    await Promise.all(
      [aliceTab1, aliceTab2, bobSocket].map((socket) => subscribe(socket, [post.id])),
    );
    const carolEvents = collectEvents(carolSocket, POST_LIKE_COUNT);
    const tab1Event = nextEvent(aliceTab1, POST_LIKE_COUNT);
    const tab2Event = nextEvent(aliceTab2, POST_LIKE_COUNT);
    const bobEvent = nextEvent(bobSocket, POST_LIKE_COUNT);
    const counts = new Map([
      [alice.id, 1],
      [bob.id, 2],
    ]);

    await emitToPostSubscribers(post.id, POST_LIKE_COUNT, (userId) =>
      Promise.resolve({ postId: post.id, likeCount: counts.get(userId) ?? -1 }),
    );

    await expect(tab1Event).resolves.toEqual({ postId: post.id, likeCount: 1 });
    await expect(tab2Event).resolves.toEqual({ postId: post.id, likeCount: 1 });
    await expect(bobEvent).resolves.toEqual({ postId: post.id, likeCount: 2 });
    // Carol isn't subscribed: her only event is the one sent to her user room afterwards.
    const carolMarker = nextEvent(carolSocket, POST_LIKE_COUNT);
    emitToUser(carol.id, POST_LIKE_COUNT, { postId: post.id, likeCount: 0 });
    await carolMarker;
    expect(carolEvents).toEqual([{ postId: post.id, likeCount: 0 }]);
  });

  test('a null payload or a failed one sends that user nothing, and others still get theirs', async () => {
    const [alice, bob, carol] = await Promise.all([createUser(), createUser(), createUser()]);
    const post = await createPost(alice.id);
    const [aliceSocket, bobSocket, carolSocket] = await Promise.all([
      connectAs(testServer.url, alice),
      connectAs(testServer.url, bob),
      connectAs(testServer.url, carol),
    ]);
    await Promise.all(
      [aliceSocket, bobSocket, carolSocket].map((socket) => subscribe(socket, [post.id])),
    );
    const bobEvents = collectEvents(bobSocket, POST_LIKE_COUNT);
    const carolEvents = collectEvents(carolSocket, POST_LIKE_COUNT);
    const aliceEvent = nextEvent(aliceSocket, POST_LIKE_COUNT);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    await emitToPostSubscribers(post.id, POST_LIKE_COUNT, (userId) => {
      if (userId === bob.id) return Promise.resolve(null);
      if (userId === carol.id) return Promise.reject(new Error('query failed'));
      return Promise.resolve({ postId: post.id, likeCount: 5 });
    });

    await expect(aliceEvent).resolves.toEqual({ postId: post.id, likeCount: 5 });
    expect(console.error).toHaveBeenCalledTimes(1);
    const markers = [
      nextEvent(bobSocket, POST_LIKE_COUNT),
      nextEvent(carolSocket, POST_LIKE_COUNT),
    ];
    emitToUser(bob.id, POST_LIKE_COUNT, { postId: post.id, likeCount: 0 });
    emitToUser(carol.id, POST_LIKE_COUNT, { postId: post.id, likeCount: 0 });
    await Promise.all(markers);
    expect(bobEvents).toEqual([{ postId: post.id, likeCount: 0 }]);
    expect(carolEvents).toEqual([{ postId: post.id, likeCount: 0 }]);
  });

  test('emitToPostSubscribers is a no-op once realtime is closed', async () => {
    const payloadFor = vi.fn(() => Promise.resolve({ postId: 'x', likeCount: 1 }));
    await closeRealtime();

    await emitToPostSubscribers('x', POST_LIKE_COUNT, payloadFor);

    expect(payloadFor).not.toHaveBeenCalled();
  });
});

describe('publishSafely', () => {
  test('logs a failed push instead of throwing', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    await expect(publishSafely('test push', Promise.reject(new Error('boom')))).resolves.toBe(
      undefined,
    );
    expect(console.error).toHaveBeenCalledWith('[realtime] test push failed', expect.any(Error));
  });
});
