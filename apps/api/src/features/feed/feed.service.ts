import type { Paginated, PostDTO } from '@odin/shared';
import { prisma } from '../../core/db.js';
import { keysetOrderBy, keysetWhere, toPage, type PageQuery } from '../../core/pagination.js';
import { postSelect, toPostDTO } from '../../core/postDto.js';
import { visibleUserWhere } from '../../core/visibility.js';

/**
 * The home feed (spec 5.3): live top-level posts by the viewer and the users they follow, by
 * visible authors, newest first. Replies and tombstones never appear here.
 */
export async function getFeed(
  viewerId: string,
  { cursor, limit }: PageQuery,
): Promise<Paginated<PostDTO>> {
  const rows = await prisma.post.findMany({
    where: {
      parentId: null,
      deletedAt: null,
      author: {
        AND: [
          visibleUserWhere(viewerId),
          { OR: [{ id: viewerId }, { followers: { some: { followerId: viewerId } } }] },
        ],
      },
      ...keysetWhere(cursor, 'desc'),
    },
    orderBy: keysetOrderBy('desc'),
    take: limit + 1,
    select: postSelect(viewerId),
  });
  return toPage(rows, limit, toPostDTO);
}
