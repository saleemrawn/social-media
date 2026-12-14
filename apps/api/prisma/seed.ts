/**
 * Reproducible dev / E2E dataset (spec section 4). Re-runnable: it empties every table first.
 * Every seeded account is verified and uses one password: `SEED_PASSWORD`, else the default below.
 * A user whose display name has a photo in `seed/avatars/` gets it as their avatar.
 */
import { faker } from '@faker-js/faker';
import { validatePassword } from '@odin/shared';
import bcrypt from 'bcrypt';
import { config } from '../src/core/config.js';
import { prisma } from '../src/core/db.js';
import { withSeedAvatars } from './seed/avatars.js';
import { buildGraph } from './seed/graph.js';
import { buildNotifications } from './seed/notifications.js';
import { buildPosts } from './seed/posts.js';
import { buildUsers } from './seed/users.js';
import { truncateAllTables } from './truncate.js';

const SEED = 20_261_208;
const DEFAULT_SEED_PASSWORD = 'Odin-dev-2026!';
const BCRYPT_ROUNDS = 12;

const FIXED_USERNAMES = ['alice', 'bob', 'carol'] as const;
const RANDOM_USER_COUNT = 50;
const PRIVATE_USER_RATIO = 0.1;
const DEACTIVATED_USER_COUNT = 3;
const HISTORY_DAYS = 90;

const BLOCK_COUNT = 5;
const MIN_FOLLOWS_PER_USER = 3;
const MAX_FOLLOWS_PER_USER = 15;
const PENDING_REQUEST_RATIO = 0.3;

const MAX_TOP_LEVEL_POSTS_PER_USER = 15;
const REPLY_COUNT = 250;
const MAX_THREAD_DEPTH = 3;
const EDITED_POST_RATIO = 0.05;
const TOMBSTONE_COUNT = 5;
const MAX_LIKES_PER_USER = 30;
const READ_NOTIFICATION_RATIO = 0.6;

/** The shared password, held to the same rules as a real one (spec section 12). */
function seedPassword(): string {
  const password = process.env.SEED_PASSWORD || DEFAULT_SEED_PASSWORD;
  const error = validatePassword(password);
  if (error) throw new Error(`SEED_PASSWORD is not a valid password: ${error}`);
  return password;
}

/** Start of the current UTC day: dates stay recent yet identical for every run on the same day. */
function startOfUtcDay(): Date {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

async function main(): Promise<void> {
  if (config.isProduction) throw new Error('Refusing to seed a production database');
  const password = seedPassword();
  faker.seed(SEED);
  faker.setDefaultRefDate(startOfUtcDay());

  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  const users = await withSeedAvatars(
    buildUsers(
      {
        fixedUsernames: FIXED_USERNAMES,
        randomUserCount: RANDOM_USER_COUNT,
        privateRatio: PRIVATE_USER_RATIO,
        deactivatedCount: DEACTIVATED_USER_COUNT,
        historyDays: HISTORY_DAYS,
      },
      passwordHash,
    ),
  );
  const graph = buildGraph(users, {
    fixedUsernames: FIXED_USERNAMES,
    blockCount: BLOCK_COUNT,
    minFollowsPerUser: MIN_FOLLOWS_PER_USER,
    maxFollowsPerUser: MAX_FOLLOWS_PER_USER,
    pendingRequestRatio: PENDING_REQUEST_RATIO,
  });
  const { posts, likes } = buildPosts(users, graph, {
    historyDays: HISTORY_DAYS,
    maxTopLevelPostsPerUser: MAX_TOP_LEVEL_POSTS_PER_USER,
    replyCount: REPLY_COUNT,
    maxThreadDepth: MAX_THREAD_DEPTH,
    editedRatio: EDITED_POST_RATIO,
    tombstoneCount: TOMBSTONE_COUNT,
    maxLikesPerUser: MAX_LIKES_PER_USER,
  });
  const notifications = buildNotifications(
    { posts, likes, follows: graph.follows, followRequests: graph.followRequests },
    READ_NOTIFICATION_RATIO,
  );

  await truncateAllTables(prisma);
  await prisma.$transaction([
    prisma.user.createMany({ data: users }),
    prisma.block.createMany({ data: graph.blocks }),
    prisma.follow.createMany({
      data: graph.follows.map(({ wasAccepted: _, ...follow }) => follow),
    }),
    prisma.followRequest.createMany({ data: graph.followRequests }),
    prisma.post.createMany({ data: posts.map(({ depth: _, ...post }) => post) }),
    prisma.like.createMany({ data: likes }),
    prisma.notification.createMany({ data: notifications }),
  ]);

  console.log(
    `Seeded ${users.length} users, ${posts.length} posts, ${likes.length} likes, ` +
      `${graph.follows.length} follows, ${graph.followRequests.length} follow requests, ` +
      `${graph.blocks.length} blocks, ${notifications.length} notifications.`,
  );
  const withoutAvatar = users.filter((user) => !user.avatarPath).map((user) => user.username);
  console.log(
    `${users.length - withoutAvatar.length} users have an avatar` +
      (withoutAvatar.length > 0 ? `; no photo for ${withoutAvatar.join(', ')}.` : '.'),
  );
  console.log(`Every account's password is "${password}" (try ${FIXED_USERNAMES.join(', ')}).`);
}

main()
  .catch((error: unknown) => {
    console.error('Seed failed', error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
