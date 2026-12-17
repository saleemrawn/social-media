import { describe, expect, test } from 'vitest';
import { POST_SUBSCRIPTIONS_MAX, REALTIME_EVENTS, parsePostSubscription } from './realtime.js';

const ID_A = '6f1c2a4e-1b2c-4d5e-8f90-123456789abc';
const ID_B = '00000000-0000-4000-8000-000000000000';

function ids(count: number): string[] {
  return Array.from(
    { length: count },
    (_, index) => `00000000-0000-4000-8000-${index.toString().padStart(12, '0')}`,
  );
}

describe('REALTIME_EVENTS', () => {
  test('names the events of spec section 8', () => {
    expect(REALTIME_EVENTS).toEqual({
      NOTIFICATION_NEW: 'notification:new',
      NOTIFICATION_UNREAD_COUNT: 'notification:unread_count',
      FEED_NEW_POST: 'feed:new_post',
      POST_LIKE_COUNT: 'post:like_count',
      POST_DELETED: 'post:deleted',
      POST_SUBSCRIBE: 'post:subscribe',
      POST_UNSUBSCRIBE: 'post:unsubscribe',
    });
  });

  test('is frozen', () => {
    expect(Object.isFrozen(REALTIME_EVENTS)).toBe(true);
  });
});

describe('parsePostSubscription', () => {
  test('accepts a list of UUIDs', () => {
    expect(parsePostSubscription({ postIds: [ID_A, ID_B] })).toEqual({
      ok: true,
      postIds: [ID_A, ID_B],
    });
  });

  test('accepts upper-case UUIDs', () => {
    expect(parsePostSubscription({ postIds: [ID_A.toUpperCase()] })).toEqual({
      ok: true,
      postIds: [ID_A.toUpperCase()],
    });
  });

  test('drops repeated ids', () => {
    expect(parsePostSubscription({ postIds: [ID_A, ID_B, ID_A] })).toEqual({
      ok: true,
      postIds: [ID_A, ID_B],
    });
  });

  test(`accepts exactly ${POST_SUBSCRIPTIONS_MAX} ids`, () => {
    expect(parsePostSubscription({ postIds: ids(POST_SUBSCRIPTIONS_MAX) })).toMatchObject({
      ok: true,
    });
  });

  test.each([
    ['undefined', undefined],
    ['null', null],
    ['a string', 'post'],
    ['an array', [ID_A]],
    ['an object without postIds', {}],
    ['postIds that is not an array', { postIds: ID_A }],
    ['an empty list', { postIds: [] }],
    ['a non-string id', { postIds: [42] }],
    ['an id that is not a UUID', { postIds: ['not-a-uuid'] }],
    ['a UUID with extra characters', { postIds: [`${ID_A}x`] }],
    ['too many ids', { postIds: ids(POST_SUBSCRIPTIONS_MAX + 1) }],
  ])('refuses %s', (_label, value) => {
    expect(parsePostSubscription(value)).toEqual({
      ok: false,
      message: expect.any(String) as string,
    });
  });
});
