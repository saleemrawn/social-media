import { describe, expect, test } from 'vitest';
import { REALTIME_EVENTS } from './realtime.js';

describe('REALTIME_EVENTS', () => {
  test('names the notification events of spec section 8', () => {
    expect(REALTIME_EVENTS).toEqual({
      NOTIFICATION_NEW: 'notification:new',
      NOTIFICATION_UNREAD_COUNT: 'notification:unread_count',
    });
  });

  test('is frozen', () => {
    expect(Object.isFrozen(REALTIME_EVENTS)).toBe(true);
  });
});
