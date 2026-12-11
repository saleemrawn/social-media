import { describe, expect, test } from 'vitest';
import { formatFullTime, formatJoinDate, formatPostTime } from './formatPostTime';

// Midday UTC, so the calendar date is the same in every time zone the tests may run in.
const NOW = new Date('2026-06-15T12:00:00Z');

function before(milliseconds: number): string {
  return new Date(NOW.getTime() - milliseconds).toISOString();
}

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;

describe('formatPostTime', () => {
  test('says "now" for under a minute ago', () => {
    expect(formatPostTime(before(59 * SECOND), NOW)).toBe('now');
  });

  test('says "now" for a time slightly in the future (clock skew)', () => {
    expect(formatPostTime(before(-5 * SECOND), NOW)).toBe('now');
  });

  test('counts whole minutes under an hour', () => {
    expect(formatPostTime(before(MINUTE), NOW)).toBe('1m');
    expect(formatPostTime(before(59 * MINUTE + 59 * SECOND), NOW)).toBe('59m');
  });

  test('counts whole hours under a day', () => {
    expect(formatPostTime(before(HOUR), NOW)).toBe('1h');
    expect(formatPostTime(before(23 * HOUR + 59 * MINUTE), NOW)).toBe('23h');
  });

  test('shows month and day from a day ago within the same year', () => {
    expect(formatPostTime('2026-03-03T12:00:00Z', NOW)).toBe('Mar 3');
  });

  test('adds the year for an earlier year', () => {
    expect(formatPostTime('2025-12-24T12:00:00Z', NOW)).toBe('Dec 24, 2025');
  });

  test('gives an empty string for an invalid timestamp instead of throwing', () => {
    expect(formatPostTime('not a date', NOW)).toBe('');
  });

  test('uses the current time by default', () => {
    expect(formatPostTime(new Date().toISOString())).toBe('now');
  });
});

describe('formatFullTime', () => {
  test('gives the full date and time', () => {
    expect(formatFullTime('2026-03-03T12:00:00Z')).toMatch(/^Mar 3, 2026, \d{1,2}:\d{2}\s?[AP]M$/);
  });

  test('gives an empty string for an invalid timestamp instead of throwing', () => {
    expect(formatFullTime('')).toBe('');
  });
});

describe('formatJoinDate', () => {
  test('gives the month and year an account was created', () => {
    expect(formatJoinDate('2025-03-15T12:00:00Z')).toBe('Joined March 2025');
  });

  test('gives an empty string for an invalid timestamp instead of throwing', () => {
    expect(formatJoinDate('not a date')).toBe('');
  });
});
