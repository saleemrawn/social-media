import { faker } from '@faker-js/faker';
import { REALTIME_EVENTS, type NotificationNewEvent } from '@odin/shared';
import request from 'supertest';
import { afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { authHeader } from '../../../test/auth.js';
import {
  createFollowRequest,
  createLike,
  createNotification as createStoredNotification,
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
import { prisma } from '../../core/db.js';
import { publishNotifications } from './index.js';

const { NOTIFICATION_NEW, NOTIFICATION_UNREAD_COUNT } = REALTIME_EVENTS;

type Viewer = { id: string };

let testServer: TestServer;

function api() {
  return request(testServer.server);
}

function like(viewer: Viewer, postId: string) {
  return api().post(`/api/posts/${postId}/like`).set(authHeader(viewer));
}

function follow(viewer: Viewer, username: string) {
  return api().post(`/api/users/${username}/follow`).set(authHeader(viewer));
}

function newNotification(socket: ClientSocket): Promise<NotificationNewEvent> {
  return nextEvent(socket, NOTIFICATION_NEW);
}

beforeAll(() => {
  faker.seed(4011);
});

beforeEach(async () => {
  testServer = await startTestServer();
});

afterEach(async () => {
  disconnectClients();
  await testServer.close();
  vi.restoreAllMocks();
});

describe('notification:new', () => {
  test('a like sends the author the notification, then the unread count', async () => {
    const [author, liker] = await Promise.all([createUser(), createUser()]);
    const post = await createPost(author.id);
    const socket = await connectAs(testServer.url, author);
    const received = newNotification(socket);
    const count = nextEvent(socket, NOTIFICATION_UNREAD_COUNT);

    const res = await like(liker, post.id);

    expect(res.status).toBe(200);
    const { notification } = await received;
    expect(notification).toMatchObject({
      type: 'LIKE',
      actor: { id: liker.id, username: liker.username },
      post: { id: post.id, likeCount: 1 },
      read: false,
    });
    expect(notification.id).toEqual(expect.any(String));
    await expect(count).resolves.toEqual({ count: 1 });
  });

  test('builds the post from the recipient’s view', async () => {
    const [author, liker] = await Promise.all([createUser(), createUser()]);
    const post = await createPost(author.id);
    await createLike(author.id, post.id);
    const socket = await connectAs(testServer.url, author);
    const received = newNotification(socket);

    await like(liker, post.id);

    const { notification } = await received;
    expect(notification.post).toMatchObject({ likeCount: 2, likedByMe: true });
  });

  test('a reply notifies the parent’s author with the reply', async () => {
    const [author, replier] = await Promise.all([createUser(), createUser()]);
    const parent = await createPost(author.id);
    const socket = await connectAs(testServer.url, author);
    const received = newNotification(socket);

    const res = await api()
      .post('/api/posts')
      .set(authHeader(replier))
      .send({ content: 'nice one', parentId: parent.id });

    expect(res.status).toBe(201);
    const { notification } = await received;
    expect(notification).toMatchObject({
      type: 'REPLY',
      actor: { id: replier.id },
      post: { id: (res.body as { id: string }).id, content: 'nice one' },
    });
  });

  test('a follow notifies the followed user', async () => {
    const [target, follower] = await Promise.all([createUser(), createUser()]);
    const socket = await connectAs(testServer.url, target);
    const received = newNotification(socket);

    await follow(follower, target.username);

    const { notification } = await received;
    expect(notification).toMatchObject({ type: 'FOLLOW', actor: { id: follower.id } });
    expect(notification.post).toBeUndefined();
  });

  test('a request to follow a private account notifies its owner', async () => {
    const [target, requester] = await Promise.all([createUser({ isPrivate: true }), createUser()]);
    const socket = await connectAs(testServer.url, target);
    const received = newNotification(socket);

    await follow(requester, target.username);

    await expect(received).resolves.toMatchObject({
      notification: { type: 'FOLLOW_REQUEST', actor: { id: requester.id } },
    });
  });

  test('accepting a request notifies the requester', async () => {
    const [target, requester] = await Promise.all([createUser({ isPrivate: true }), createUser()]);
    await createFollowRequest(requester.id, target.id);
    const socket = await connectAs(testServer.url, requester);
    const received = newNotification(socket);

    const res = await api()
      .post(`/api/me/follow-requests/${requester.id}/accept`)
      .set(authHeader(target));

    expect(res.status).toBe(204);
    await expect(received).resolves.toMatchObject({
      notification: { type: 'FOLLOW_ACCEPTED', actor: { id: target.id } },
    });
  });

  test('going public notifies every pending requester', async () => {
    const [target, first, second] = await Promise.all([
      createUser({ isPrivate: true }),
      createUser(),
      createUser(),
    ]);
    await createFollowRequest(first.id, target.id);
    await createFollowRequest(second.id, target.id);
    const firstSocket = await connectAs(testServer.url, first);
    const secondSocket = await connectAs(testServer.url, second);
    const firstReceived = newNotification(firstSocket);
    const secondReceived = newNotification(secondSocket);

    const res = await api().patch('/api/me').set(authHeader(target)).send({ isPrivate: false });

    expect(res.status).toBe(200);
    const accepted = { notification: { type: 'FOLLOW_ACCEPTED', actor: { id: target.id } } };
    await expect(firstReceived).resolves.toMatchObject(accepted);
    await expect(secondReceived).resolves.toMatchObject(accepted);
  });

  test('self-actions push nothing', async () => {
    const [author, liker] = await Promise.all([createUser(), createUser()]);
    const post = await createPost(author.id);
    const socket = await connectAs(testServer.url, author);
    const events = collectEvents(socket, NOTIFICATION_NEW);

    await like(author, post.id);
    await api()
      .post('/api/posts')
      .set(authHeader(author))
      .send({ content: 'talking to myself', parentId: post.id });
    // Events arrive in order, so once the liker's lands, none came before it.
    const received = newNotification(socket);
    await like(liker, post.id);
    await received;

    expect(events.map((event) => event.notification.actor.id)).toEqual([liker.id]);
  });

  test('repeating a like pushes once', async () => {
    const [author, liker, other] = await Promise.all([createUser(), createUser(), createUser()]);
    const post = await createPost(author.id);
    const socket = await connectAs(testServer.url, author);
    const events = collectEvents(socket, NOTIFICATION_NEW);

    await like(liker, post.id);
    await like(liker, post.id);
    const last = nextEventFrom(socket, other.id);
    await like(other, post.id);
    await last;

    expect(events.map((event) => event.notification.actor.id)).toEqual([liker.id, other.id]);
  });

  test('other users receive nothing', async () => {
    const [author, liker, bystander] = await Promise.all([
      createUser(),
      createUser(),
      createUser(),
    ]);
    const post = await createPost(author.id);
    const authorSocket = await connectAs(testServer.url, author);
    const bystanderSocket = await connectAs(testServer.url, bystander);
    const bystanderEvents = collectEvents(bystanderSocket, NOTIFICATION_NEW);
    const authorReceived = newNotification(authorSocket);

    await like(liker, post.id);
    await authorReceived;
    const bystanderReceived = newNotification(bystanderSocket);
    await follow(liker, bystander.username);
    await bystanderReceived;

    expect(bystanderEvents.map((event) => event.notification.type)).toEqual(['FOLLOW']);
  });
});

/** The next notification:new on `socket` whose actor is `actorId`. */
function nextEventFrom(socket: ClientSocket, actorId: string): Promise<void> {
  return new Promise((resolve) => {
    const listener = (event: NotificationNewEvent) => {
      if (event.notification.actor.id !== actorId) return;
      socket.off(NOTIFICATION_NEW, listener);
      resolve();
    };
    socket.on(NOTIFICATION_NEW, listener);
  });
}

describe('publishNotifications', () => {
  test('skips a notification the list would hide, but still sends the count', async () => {
    const [recipient, actor] = await Promise.all([
      createUser(),
      createUser({ deactivatedAt: new Date() }),
    ]);
    const hidden = await createStoredNotification(recipient.id, actor.id);
    const socket = await connectAs(testServer.url, recipient);
    const events = collectEvents(socket, NOTIFICATION_NEW);
    const count = nextEvent(socket, NOTIFICATION_UNREAD_COUNT);

    await publishNotifications([{ id: hidden.id, recipientId: recipient.id }, null]);

    await expect(count).resolves.toEqual({ count: 0 });
    expect(events).toEqual([]);
  });

  test('queries nothing for a recipient with no socket open', async () => {
    const [recipient, actor] = await Promise.all([createUser(), createUser()]);
    const stored = await createStoredNotification(recipient.id, actor.id);
    const lookup = vi.spyOn(prisma.notification, 'findFirst');

    await publishNotifications([{ id: stored.id, recipientId: recipient.id }]);

    expect(lookup).not.toHaveBeenCalled();
  });

  test('logs a failed push and keeps the action’s response', async () => {
    const [author, liker] = await Promise.all([createUser(), createUser()]);
    const post = await createPost(author.id);
    await connectAs(testServer.url, author);
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(prisma.notification, 'findFirst').mockRejectedValueOnce(new Error('connection lost'));

    const res = await like(liker, post.id);

    expect(res.status).toBe(200);
    expect(logged).toHaveBeenCalled();
    await expect(prisma.like.count({ where: { postId: post.id } })).resolves.toBe(1);
  });
});

describe('notification:unread_count', () => {
  test('marking notifications read sends the new count', async () => {
    const [recipient, actor] = await Promise.all([createUser(), createUser()]);
    await createStoredNotification(recipient.id, actor.id);
    const socket = await connectAs(testServer.url, recipient);
    const count = nextEvent(socket, NOTIFICATION_UNREAD_COUNT);

    const res = await api().post('/api/notifications/read').set(authHeader(recipient)).send({});

    expect(res.status).toBe(204);
    await expect(count).resolves.toEqual({ count: 0 });
  });

  test('a failed count push is logged and mark-read still succeeds', async () => {
    const recipient = await createUser();
    await connectAs(testServer.url, recipient);
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(prisma.notification, 'count').mockRejectedValueOnce(new Error('connection lost'));

    const res = await api().post('/api/notifications/read').set(authHeader(recipient)).send({});

    expect(res.status).toBe(204);
    expect(logged).toHaveBeenCalled();
  });
});
