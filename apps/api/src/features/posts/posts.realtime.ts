import { REALTIME_EVENTS } from '@odin/shared';
import { prisma } from '../../core/db.js';
import {
  emitToPost,
  emitToUser,
  isUserConnected,
  publishSafely,
} from '../../core/realtime/index.js';

interface NewPost {
  id: string;
  authorId: string;
}

async function pushToFollowers({ id, authorId }: NewPost): Promise<void> {
  const follows = await prisma.follow.findMany({
    where: { followingId: authorId },
    select: { followerId: true },
  });
  const event = { postId: id, authorId };
  for (const { followerId } of follows) {
    if (isUserConnected(followerId)) emitToUser(followerId, REALTIME_EVENTS.FEED_NEW_POST, event);
  }
}

/**
 * Sends `feed:new_post` to each connected follower of the author after a top-level post commits
 * (spec section 8). Every follower can see the post: blocking removes follows, and a private
 * account's followers are the ones it accepted. A failure is logged, never thrown.
 */
export async function publishNewPost(post: NewPost): Promise<void> {
  await publishSafely(`feed:new_post for ${post.id}`, pushToFollowers(post));
}

/**
 * Sends `post:deleted` to the post's subscribers after its delete commits (spec section 8). They
 * already have the post on screen and the event holds only its id, so one broadcast does, with no
 * visibility check per viewer. A failure is logged, never thrown.
 */
export async function publishPostDeleted(postId: string): Promise<void> {
  const push = Promise.resolve().then(() =>
    emitToPost(postId, REALTIME_EVENTS.POST_DELETED, { postId }),
  );
  await publishSafely(`post:deleted for ${postId}`, push);
}
