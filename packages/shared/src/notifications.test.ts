import { describe, expect, test } from 'vitest';
import { NOTIFICATION_TYPES } from './notifications.js';

describe('NOTIFICATION_TYPES', () => {
  test('matches the Notification.type enum in the spec', () => {
    expect(NOTIFICATION_TYPES).toEqual([
      'LIKE',
      'REPLY',
      'FOLLOW',
      'FOLLOW_REQUEST',
      'FOLLOW_ACCEPTED',
    ]);
  });
});
