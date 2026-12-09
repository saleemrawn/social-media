import { faker } from '@faker-js/faker';
import { REALTIME_EVENTS } from '@odin/shared';
import jwt from 'jsonwebtoken';
import { afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { accessTokenFor } from '../../../test/auth.js';
import { createUser } from '../../../test/factories.js';
import {
  clientSocket,
  collectEvents,
  connect,
  connectAs,
  disconnectClients,
  nextEvent,
  startTestServer,
  type TestServer,
} from '../../../test/socket.js';
import { config } from '../config.js';
import { prisma } from '../db.js';
import { closeRealtime, emitToUser, isUserConnected } from './index.js';

const UNKNOWN_USER_ID = '00000000-0000-4000-8000-000000000000';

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

  test('emits are no-ops and nobody is connected once realtime is closed', async () => {
    const user = await createUser();
    await connectAs(testServer.url, user);

    await closeRealtime();

    expect(isUserConnected(user.id)).toBe(false);
    expect(() =>
      emitToUser(user.id, REALTIME_EVENTS.NOTIFICATION_UNREAD_COUNT, { count: 1 }),
    ).not.toThrow();
  });
});
