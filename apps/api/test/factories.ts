import { faker } from '@faker-js/faker';
import { USERNAME_MAX_LENGTH, normalizeEmail } from '@odin/shared';
import bcrypt from 'bcrypt';
import { config } from '../src/core/config.js';
import { prisma } from '../src/core/db.js';
import type { Post, Prisma, User } from '../src/generated/prisma/client.js';

/** Every factory user can log in with this password. */
export const TEST_PASSWORD = 'Password123!';
/** Low cost keeps factories fast; production hashing (cost 12) is exercised by the auth feature. */
const TEST_BCRYPT_ROUNDS = 4;

let passwordHash: Promise<string> | undefined;
let sequence = 0;

function testPasswordHash(): Promise<string> {
  passwordHash ??= bcrypt.hash(TEST_PASSWORD, TEST_BCRYPT_ROUNDS);
  return passwordHash;
}

/** A Faker username made valid and unique by a numeric suffix. */
function uniqueUsername(): string {
  sequence += 1;
  const suffix = `_${sequence}`;
  const base = faker.internet
    .username()
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '')
    .slice(0, USERNAME_MAX_LENGTH - suffix.length);
  return `${base || 'user'}${suffix}`;
}

export type UserOverrides = Partial<Omit<Prisma.UserCreateInput, 'passwordHash'>>;

export async function createUser(overrides: UserOverrides = {}): Promise<User> {
  const username = overrides.username ?? uniqueUsername();
  return prisma.user.create({
    data: {
      username,
      email: normalizeEmail(`${username}@${faker.internet.domainName()}`),
      passwordHash: await testPasswordHash(),
      displayName: faker.person.fullName().slice(0, 50),
      bio: faker.lorem.sentence().slice(0, 160),
      emailVerifiedAt: new Date(),
      ...overrides,
    },
  });
}

export type PostOverrides = Partial<
  Pick<Prisma.PostUncheckedCreateInput, 'content' | 'createdAt' | 'editedAt' | 'deletedAt'>
>;

export function createPost(authorId: string, overrides: PostOverrides = {}): Promise<Post> {
  return prisma.post.create({
    data: { authorId, content: faker.lorem.sentence(), ...overrides },
  });
}

export function createReply(
  parent: Pick<Post, 'id' | 'rootId'>,
  authorId: string,
  overrides: PostOverrides = {},
): Promise<Post> {
  return prisma.post.create({
    data: {
      authorId,
      parentId: parent.id,
      rootId: parent.rootId ?? parent.id,
      content: faker.lorem.sentence(),
      ...overrides,
    },
  });
}

export function createFollow(
  followerId: string,
  followingId: string,
  overrides: Partial<Pick<Prisma.FollowUncheckedCreateInput, 'createdAt'>> = {},
) {
  return prisma.follow.create({ data: { followerId, followingId, ...overrides } });
}

export function createFollowRequest(requesterId: string, targetId: string) {
  return prisma.followRequest.create({ data: { requesterId, targetId } });
}

export function createLike(
  userId: string,
  postId: string,
  overrides: Partial<Pick<Prisma.LikeUncheckedCreateInput, 'createdAt'>> = {},
) {
  return prisma.like.create({ data: { userId, postId, ...overrides } });
}

export function createBlock(
  blockerId: string,
  blockedId: string,
  overrides: Partial<Pick<Prisma.BlockUncheckedCreateInput, 'createdAt'>> = {},
) {
  return prisma.block.create({ data: { blockerId, blockedId, ...overrides } });
}

export type NotificationOverrides = Partial<
  Pick<Prisma.NotificationUncheckedCreateInput, 'type' | 'postId' | 'readAt' | 'createdAt'>
>;

/** A FOLLOW notification from `actorId` to `recipientId` unless overridden. */
export function createNotification(
  recipientId: string,
  actorId: string,
  overrides: NotificationOverrides = {},
) {
  return prisma.notification.create({
    data: { recipientId, actorId, type: 'FOLLOW', ...overrides },
  });
}

export type ResetTokenOverrides = Partial<
  Pick<Prisma.PasswordResetTokenUncheckedCreateInput, 'expiresAt' | 'usedAt'>
>;

/** An outstanding password reset token row; tests that need a usable link go through the API. */
export function createResetToken(userId: string, overrides: ResetTokenOverrides = {}) {
  return prisma.passwordResetToken.create({
    data: {
      userId,
      tokenHash: faker.string.hexadecimal({ length: 64, casing: 'lower', prefix: '' }),
      expiresAt: new Date(Date.now() + config.resetTokenTtlMs),
      ...overrides,
    },
  });
}

export type VerificationTokenOverrides = Partial<
  Pick<Prisma.EmailVerificationTokenUncheckedCreateInput, 'expiresAt' | 'usedAt'>
>;

/** An outstanding verification token row for `email`; usable links come through the API. */
export function createVerificationToken(
  userId: string,
  email: string,
  overrides: VerificationTokenOverrides = {},
) {
  return prisma.emailVerificationToken.create({
    data: {
      userId,
      email,
      tokenHash: faker.string.hexadecimal({ length: 64, casing: 'lower', prefix: '' }),
      expiresAt: new Date(Date.now() + config.verifyTokenTtlMs),
      ...overrides,
    },
  });
}
