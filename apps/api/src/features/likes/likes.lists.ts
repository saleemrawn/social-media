import type { Paginated, PostDTO } from '@odin/shared';
import { prisma } from '../../core/db.js';
import { keysetOrderBy, keysetWhere, toPage, type PageQuery } from '../../core/pagination.js';
import { postSelect, toPostDTO } from '../../core/postDto.js';
import { findContentUser } from '../../core/userLookup.js';
import { livePostWhere } from '../../core/visibility.js';

/**
 * GET /users/:username/likes: the live posts the user liked whose authors the viewer can see,
 * newest like first. `Like` has no id, so ties on `createdAt` break on `postId`, which is unique
 * within one user's likes.
 */
export async function listUserLikes(
  viewerId: string,
  username: string,
  { cursor, limit }: PageQuery,
): Promise<Paginated<PostDTO>> {
  const user = await findContentUser(viewerId, username);
  const rows = await prisma.like.findMany({
    where: {
      userId: user.id,
      post: livePostWhere(viewerId),
      ...keysetWhere(cursor, 'desc', 'postId'),
    },
    orderBy: keysetOrderBy('desc', 'postId'),
    take: limit + 1,
    select: { createdAt: true, post: { select: postSelect(viewerId) } },
  });
  const entries = rows.map(({ createdAt, post }) => ({ createdAt, id: post.id, post }));
  return toPage(entries, limit, (entry) => toPostDTO(entry.post));
}
