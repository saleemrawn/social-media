import { describe, expect, test } from 'vitest';
import { POST_SUBSCRIPTIONS_MAX } from '@odin/shared';
import { createFakeSocket, emitsOf, subscribedPostIds } from '@/test/fakeSocket';
import type { FakeSocket } from '@/test/fakeSocket';
import { PostSubscriptions } from './postSubscriptions';
import type { AppSocket } from './socket';

/** Retains and releases are sent in a microtask, so let it run. */
async function flushed(): Promise<void> {
  await Promise.resolve();
}

function aConnectedSocket(): { socket: AppSocket; fake: FakeSocket } {
  const socket = createFakeSocket('access-token');
  const fake = socket as unknown as FakeSocket;
  fake.connected = true;
  return { socket, fake };
}

function attached() {
  const registry = new PostSubscriptions();
  const { socket, fake } = aConnectedSocket();
  registry.attach(socket);
  return { registry, socket, fake };
}

const ids = (count: number, from = 0) =>
  Array.from({ length: count }, (_, index) => `post-${from + index}`);

describe('PostSubscriptions', () => {
  test('sends the posts retained in one tick as one subscribe', async () => {
    const { registry, fake } = attached();

    registry.retain(['p1']);
    registry.retain(['p2', 'p3']);
    await flushed();

    expect(emitsOf('post:subscribe', fake).map(({ payload }) => payload.postIds)).toEqual([
      ['p1', 'p2', 'p3'],
    ]);
  });

  test('keeps a post subscribed while anything still holds it', async () => {
    const { registry, fake } = attached();
    registry.retain(['p1']);
    registry.retain(['p1']);
    await flushed();

    registry.release(['p1']);
    await flushed();
    expect(subscribedPostIds(fake)).toEqual(['p1']);
    expect(emitsOf('post:subscribe', fake)).toHaveLength(1);

    registry.release(['p1']);
    await flushed();
    expect(subscribedPostIds(fake)).toEqual([]);
    expect(emitsOf('post:unsubscribe', fake).map(({ payload }) => payload.postIds)).toEqual([
      ['p1'],
    ]);
  });

  test('sends nothing for a post retained and released in the same tick', async () => {
    const { registry, fake } = attached();

    registry.retain(['p1']);
    registry.release(['p1']);
    registry.retain(['p1']);
    await flushed();

    expect(fake.emitted.map(({ event }) => event)).toEqual(['post:subscribe']);
  });

  test('sends nothing while detached, then subscribes everything wanted on attach', async () => {
    const registry = new PostSubscriptions();
    registry.retain(['p1', 'p2']);
    await flushed();

    const { socket, fake } = aConnectedSocket();
    registry.attach(socket);
    registry.detach(socket);
    registry.retain(['p3']);
    await flushed();
    expect(emitsOf('post:subscribe', fake).map(({ payload }) => payload.postIds)).toEqual([
      ['p1', 'p2'],
    ]);

    registry.attach(socket);
    expect(subscribedPostIds(fake)).toEqual(['p1', 'p2', 'p3']);
  });

  test('subscribes everything again on a reconnect, whose server socket has no rooms', async () => {
    const { registry, socket, fake } = attached();
    registry.retain(['p1', 'p2']);
    await flushed();

    registry.detach(socket);
    registry.attach(socket);

    const subscribes = emitsOf('post:subscribe', fake).map(({ payload }) => payload.postIds);
    expect(subscribes).toEqual([
      ['p1', 'p2'],
      ['p1', 'p2'],
    ]);
  });

  test('ignores detaching a socket other than the current one', async () => {
    const registry = new PostSubscriptions();
    const first = aConnectedSocket();
    const second = aConnectedSocket();
    registry.attach(first.socket);
    registry.attach(second.socket);

    registry.detach(first.socket);
    registry.retain(['p1']);
    await flushed();

    expect(subscribedPostIds(second.fake)).toEqual(['p1']);
  });

  test(`keeps the ${POST_SUBSCRIPTIONS_MAX} most recent posts, leaving old ones first`, async () => {
    const { registry, fake } = attached();
    registry.retain(ids(POST_SUBSCRIPTIONS_MAX));
    await flushed();

    registry.retain(ids(2, POST_SUBSCRIPTIONS_MAX));
    await flushed();

    expect(fake.emitted.slice(1).map(({ event, payload }) => [event, payload.postIds])).toEqual([
      ['post:unsubscribe', ['post-0', 'post-1']],
      ['post:subscribe', ids(2, POST_SUBSCRIPTIONS_MAX)],
    ]);
    expect(subscribedPostIds(fake)).toHaveLength(POST_SUBSCRIPTIONS_MAX);
  });

  test('counts a post retained again as recent', async () => {
    const { registry, fake } = attached();
    registry.retain(ids(POST_SUBSCRIPTIONS_MAX));
    registry.retain(['post-0']);
    await flushed();

    registry.retain(['newest']);
    await flushed();

    expect(emitsOf('post:unsubscribe', fake).map(({ payload }) => payload.postIds)).toEqual([
      ['post-1'],
    ]);
  });

  test('subscribes a post that waited for room once room frees up', async () => {
    const { registry, fake } = attached();
    registry.retain(ids(POST_SUBSCRIPTIONS_MAX + 1));
    await flushed();
    expect(subscribedPostIds(fake)).not.toContain('post-0');

    registry.release(['post-100']);
    await flushed();

    expect(subscribedPostIds(fake)).toContain('post-0');
    expect(subscribedPostIds(fake)).toHaveLength(POST_SUBSCRIPTIONS_MAX);
  });

  test('sends a refused subscribe again with the next change', async () => {
    const { registry, fake } = attached();
    registry.retain(['p1']);
    await flushed();

    emitsOf('post:subscribe', fake)[0]?.ack({
      error: { code: 'INTERNAL_ERROR', message: 'Something went wrong' },
    });
    registry.retain(['p2']);
    await flushed();

    expect(emitsOf('post:subscribe', fake).map(({ payload }) => payload.postIds)).toEqual([
      ['p1'],
      ['p1', 'p2'],
    ]);
  });

  test('sends a refused unsubscribe again with the next change', async () => {
    const { registry, fake } = attached();
    registry.retain(['p1', 'p2']);
    await flushed();
    registry.release(['p1']);
    await flushed();

    emitsOf('post:unsubscribe', fake)[0]?.ack({
      error: { code: 'INTERNAL_ERROR', message: 'Something went wrong' },
    });
    registry.retain(['p3']);
    await flushed();

    expect(emitsOf('post:unsubscribe', fake).map(({ payload }) => payload.postIds)).toEqual([
      ['p1'],
      ['p1'],
    ]);
  });

  test('ignores a refusal answered for an earlier connection', async () => {
    const { registry, socket, fake } = attached();
    registry.retain(['p1']);
    await flushed();
    const [firstSubscribe] = emitsOf('post:subscribe', fake);

    registry.detach(socket);
    registry.attach(socket);
    firstSubscribe?.ack({ error: { code: 'INTERNAL_ERROR', message: 'Something went wrong' } });
    registry.retain(['p2']);
    await flushed();

    expect(emitsOf('post:subscribe', fake).map(({ payload }) => payload.postIds)).toEqual([
      ['p1'],
      ['p1'],
      ['p2'],
    ]);
  });

  test('keeps the posts of an accepted subscribe', async () => {
    const { registry, fake } = attached();
    registry.retain(['p1']);
    await flushed();

    emitsOf('post:subscribe', fake)[0]?.ack({ postIds: ['p1'] });
    registry.retain(['p2']);
    await flushed();

    expect(emitsOf('post:subscribe', fake).map(({ payload }) => payload.postIds)).toEqual([
      ['p1'],
      ['p2'],
    ]);
  });
});
