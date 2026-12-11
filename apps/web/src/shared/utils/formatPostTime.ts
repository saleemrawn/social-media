const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

/** The UI copy is English, so dates are too. */
const LOCALE = 'en-US';
const MONTH_DAY = new Intl.DateTimeFormat(LOCALE, { month: 'short', day: 'numeric' });
const MONTH_DAY_YEAR = new Intl.DateTimeFormat(LOCALE, {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
});
const FULL = new Intl.DateTimeFormat(LOCALE, { dateStyle: 'medium', timeStyle: 'short' });
const MONTH_YEAR = new Intl.DateTimeFormat(LOCALE, { month: 'long', year: 'numeric' });

function parse(iso: string): Date | null {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * A post's compact timestamp: "now", "5m", "3h", then "Mar 3", with the year added for an
 * earlier year. A time in the future (clock skew) is "now". An unparseable time is "", so one
 * bad timestamp can't break the page (`Intl` throws on an invalid date).
 */
export function formatPostTime(iso: string, now: Date = new Date()): string {
  const date = parse(iso);
  if (date === null) return '';
  const elapsed = now.getTime() - date.getTime();
  if (elapsed < MINUTE_MS) return 'now';
  if (elapsed < HOUR_MS) return `${Math.floor(elapsed / MINUTE_MS)}m`;
  if (elapsed < DAY_MS) return `${Math.floor(elapsed / HOUR_MS)}h`;
  const format = date.getFullYear() === now.getFullYear() ? MONTH_DAY : MONTH_DAY_YEAR;
  return format.format(date);
}

/** The full date and time, for a timestamp's tooltip: "Mar 3, 2026, 12:00 PM". */
export function formatFullTime(iso: string): string {
  const date = parse(iso);
  return date === null ? '' : FULL.format(date);
}

/** When an account was created, for its profile: "Joined March 2025". */
export function formatJoinDate(iso: string): string {
  const date = parse(iso);
  return date === null ? '' : `Joined ${MONTH_YEAR.format(date)}`;
}
