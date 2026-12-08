import { faker } from '@faker-js/faker';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** `days` before Faker's reference "now" (fixed per run, see seed.ts). */
export function daysAgo(days: number): Date {
  return new Date(faker.defaultRefDate().getTime() - days * MS_PER_DAY);
}

export function truncateCodePoints(value: string, max: number): string {
  return Array.from(value).slice(0, max).join('').trim();
}

export function pairKey(a: string, b: string): string {
  return `${a}:${b}`;
}

/** A date strictly after `from` and no later than the reference "now". */
export function dateAfter(from: Date): Date {
  return faker.date.between({ from, to: faker.defaultRefDate() });
}

export function pickSome<T>(items: readonly T[], min: number, max: number): T[] {
  const count = Math.min(items.length, faker.number.int({ min, max }));
  return faker.helpers.arrayElements(items, count);
}
