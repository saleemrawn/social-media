import { faker } from '@faker-js/faker';
import {
  BIO_MAX_LENGTH,
  DISPLAY_NAME_MAX_LENGTH,
  USERNAME_MAX_LENGTH,
  USERNAME_MIN_LENGTH,
  isReservedUsername,
  normalizeEmail,
} from '@odin/shared';
import type { Prisma } from '../../src/generated/prisma/client.js';
import { daysAgo, truncateCodePoints } from './utils.js';

export type SeedUser = Prisma.UserCreateManyInput & { id: string; createdAt: Date };

export interface UserVolumes {
  fixedUsernames: readonly string[];
  randomUserCount: number;
  privateRatio: number;
  deactivatedCount: number;
  historyDays: number;
}

/** Turns a Faker username into one that meets the username rules and is not taken yet. */
function toUniqueUsername(raw: string, taken: Set<string>): string {
  const base = raw
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '')
    .slice(0, USERNAME_MAX_LENGTH)
    .padEnd(USERNAME_MIN_LENGTH, '0');
  let candidate = base;
  for (let n = 1; taken.has(candidate) || isReservedUsername(candidate); n += 1) {
    const suffix = String(n);
    candidate = base.slice(0, USERNAME_MAX_LENGTH - suffix.length) + suffix;
  }
  return candidate;
}

function toUniqueEmail(username: string, taken: Set<string>): string {
  const email = normalizeEmail(faker.internet.email());
  return taken.has(email) ? `${username}@example.com` : email;
}

export function buildUsers(volumes: UserVolumes, passwordHash: string): SeedUser[] {
  const usernames = new Set<string>(volumes.fixedUsernames);
  const emails = new Set<string>();
  // Accounts predate the post history window, so every post is newer than its author.
  const historyStart = daysAgo(volumes.historyDays);

  const makeUser = (username: string, email: string): SeedUser => {
    usernames.add(username);
    emails.add(email);
    const createdAt = faker.date.past({ years: 1, refDate: historyStart });
    return {
      id: faker.string.uuid(),
      username,
      email,
      passwordHash,
      emailVerifiedAt: createdAt,
      displayName: truncateCodePoints(faker.person.fullName(), DISPLAY_NAME_MAX_LENGTH),
      bio: truncateCodePoints(faker.person.bio(), BIO_MAX_LENGTH),
      createdAt,
    };
  };

  const fixed = volumes.fixedUsernames.map((name) => makeUser(name, `${name}@example.com`));
  const random = Array.from({ length: volumes.randomUserCount }, () => {
    const username = toUniqueUsername(faker.internet.username(), usernames);
    return makeUser(username, toUniqueEmail(username, emails));
  });

  // Fixed accounts stay public and active: the E2E flows rely on that.
  const shuffled = faker.helpers.shuffle(random);
  const privateCount = Math.round(random.length * volumes.privateRatio);
  const privateIds = new Set(shuffled.slice(0, privateCount).map((u) => u.id));
  const deactivatedIds = new Set(
    shuffled.slice(privateCount, privateCount + volumes.deactivatedCount).map((u) => u.id),
  );

  return [
    ...fixed,
    ...random.map((user) => ({
      ...user,
      isPrivate: privateIds.has(user.id),
      deactivatedAt: deactivatedIds.has(user.id) ? faker.date.recent({ days: 30 }) : null,
    })),
  ];
}
