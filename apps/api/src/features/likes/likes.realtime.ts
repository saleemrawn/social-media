import { REALTIME_EVENTS, type PostLikeCountEvent } from '@odin/shared';
import { prisma } from '../../core/db.js';
import { likeStateSelect, toLikeResponse } from '../../core/postDto.js';
import { emitToPostSubscribers } from '../../core/realtime/index.js';
import { livePostWhere } from '../../core/visibility.js';

/** The post's like count as `viewerId` sees it, or null once they can no longer see the post. */
async function likeCountFor(viewerId: string, postId: string): Promise<PostLikeCountEvent | null> {
  const row = await prisma.post.findFirst({
    where: { id: postId, ...livePostWhere(viewerId) },
    select: likeStateSelect(viewerId),
  });
  return row ? { postId, likeCount: toLikeResponse(row).likeCount } : null;
}

/**
 * Sends `post:like_count` to the post's subscribers after a like or unlike commits (spec section
 * 8). `likeCount` depends on the viewer, so each subscriber gets their own, counted as REST counts
 * it. Failures are logged, never thrown.
 */
export async function publishLikeCount(postId: string): Promise<void> {
  await emitToPostSubscribers(postId, REALTIME_EVENTS.POST_LIKE_COUNT, (viewerId) =>
    likeCountFor(viewerId, postId),
  );
}
