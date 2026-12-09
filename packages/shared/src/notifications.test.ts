import { describe, expect, test } from 'vitest';
import { NOTIFICATION_READ_IDS_MAX, NOTIFICATION_TYPES } from './notifications.js';
import { PAGE_LIMIT_MAX } from './pagination.js';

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

describe('NOTIFICATION_READ_IDS_MAX', () => {
  test('covers at least one full page of notifications', () => {
    expect(NOTIFICATION_READ_IDS_MAX).toBeGreaterThanOrEqual(PAGE_LIMIT_MAX);
  });
});
