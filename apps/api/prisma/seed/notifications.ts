import { faker } from '@faker-js/faker';
import type { Prisma } from '../../src/generated/prisma/client.js';
import type { SeedFollow, SeedFollowRequest } from './graph.js';
import type { SeedLike, SeedPost } from './posts.js';
import { dateAfter } from './utils.js';

type SeedNotification = Prisma.NotificationCreateManyInput & { createdAt: Date };

interface Sources {
  posts: readonly SeedPost[];
  likes: readonly SeedLike[];
  follows: readonly SeedFollow[];
  followRequests: readonly SeedFollowRequest[];
}

/**
 * Notifications that match the seeded actions (spec 5.7). Blocked pairs never interact in the
 * seed, so only self-actions need filtering here.
 */
export function buildNotifications(sources: Sources, readRatio: number): SeedNotification[] {
  const authorOf = new Map(sources.posts.map((p) => [p.id, p.authorId]));

  const likes = sources.likes.map((like) => ({
    type: 'LIKE' as const,
    recipientId: authorOf.get(like.postId) ?? '',
    actorId: like.userId,
    postId: like.postId,
    createdAt: like.createdAt,
  }));
  const replies = sources.posts.flatMap((post) =>
    post.parentId && !post.deletedAt
      ? [
          {
            type: 'REPLY' as const,
            recipientId: authorOf.get(post.parentId) ?? '',
            actorId: post.authorId,
            postId: post.id,
            createdAt: post.createdAt,
          },
        ]
      : [],
  );
  const follows = sources.follows.map((f) =>
    f.wasAccepted
      ? {
          type: 'FOLLOW_ACCEPTED' as const,
          recipientId: f.followerId,
          actorId: f.followingId,
          createdAt: f.createdAt,
        }
      : {
          type: 'FOLLOW' as const,
          recipientId: f.followingId,
          actorId: f.followerId,
          createdAt: f.createdAt,
        },
  );
  const requests = sources.followRequests.map((r) => ({
    type: 'FOLLOW_REQUEST' as const,
    recipientId: r.targetId,
    actorId: r.requesterId,
    createdAt: r.createdAt,
  }));

  return [...likes, ...replies, ...follows, ...requests]
    .filter((n) => n.recipientId && n.recipientId !== n.actorId)
    .map((n) => ({
      ...n,
      id: faker.string.uuid(),
      readAt: faker.datatype.boolean(readRatio) ? dateAfter(n.createdAt) : null,
    }));
}
