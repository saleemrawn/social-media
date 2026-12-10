import type { LikeResponse } from '@odin/shared';
import { prisma } from '../../core/db.js';
import { likeStateSelect, toLikeResponse } from '../../core/postDto.js';
import { livePostWhere } from '../../core/visibility.js';
import {
  createNotification,
  publishNotifications,
  removeNotifications,
} from '../notifications/index.js';
import { postNotFound } from '../posts/index.js';
import { publishLikeCount } from './likes.realtime.js';

/** A post can be liked or unliked while it is live and its author is visible (spec 5.6), or 404. */
async function findLikeablePost(viewerId: string, postId: string): Promise<{ authorId: string }> {
  const post = await prisma.post.findFirst({
    where: { id: postId, ...livePostWhere(viewerId) },
    select: { authorId: true },
  });
  if (!post) throw postNotFound();
  return post;
}

/** The post's like state after the change, as the viewer sees it. */
async function likeState(viewerId: string, postId: string): Promise<LikeResponse> {
  const row = await prisma.post.findUniqueOrThrow({
    where: { id: postId },
    select: likeStateSelect(viewerId),
  });
  return toLikeResponse(row);
}

/**
 * POST /posts/:id/like: idempotent. Only a new like notifies the author (spec 5.6, 5.7) and pushes
 * the new count to the post's subscribers (spec section 8).
 */
export async function likePost(viewerId: string, postId: string): Promise<LikeResponse> {
  const { authorId } = await findLikeablePost(viewerId, postId);
  const { liked, notification } = await prisma.$transaction(async (tx) => {
    const { count } = await tx.like.createMany({
      data: [{ userId: viewerId, postId }],
      skipDuplicates: true,
    });
    if (count === 0) return { liked: false, notification: null };
    const created = await createNotification(tx, {
      type: 'LIKE',
      actorId: viewerId,
      recipientId: authorId,
      postId,
    });
    return { liked: true, notification: created };
  });
  await publishNotifications([notification]);
  if (liked) await publishLikeCount(postId);
  return likeState(viewerId, postId);
}

/**
 * DELETE /posts/:id/like: idempotent; takes back the LIKE notification (spec 5.7). Only removing
 * a like pushes the new count (spec section 8).
 */
export async function unlikePost(viewerId: string, postId: string): Promise<LikeResponse> {
  await findLikeablePost(viewerId, postId);
  const removed = await prisma.$transaction(async (tx) => {
    const { count } = await tx.like.deleteMany({ where: { userId: viewerId, postId } });
    await removeNotifications(tx, { types: ['LIKE'], actorId: viewerId, postId });
    return count > 0;
  });
  if (removed) await publishLikeCount(postId);
  return likeState(viewerId, postId);
}
