import { REALTIME_EVENTS } from '@odin/shared';
import { prisma } from '../../core/db.js';
import { emitToUser, isUserConnected, publishSafely } from '../../core/realtime/index.js';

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
