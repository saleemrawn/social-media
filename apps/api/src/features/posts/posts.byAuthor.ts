import type { Paginated, PostDTO, UserReply } from '@odin/shared';
import { prisma } from '../../core/db.js';
import { keysetOrderBy, keysetWhere, toPage, type PageQuery } from '../../core/pagination.js';
import { postSelect, toPostDTO } from '../../core/postDto.js';
import { toThreadPost } from './posts.mapper.js';

/**
 * Profile tabs (spec 5.1, section 7). Callers check that the viewer can see `authorId`'s content;
 * these only list it. Deleted posts never appear here, only in thread views.
 */

/** GET /users/:username/posts: live top-level posts, newest first. */
export async function listAuthorPosts(
  viewerId: string,
  authorId: string,
  { cursor, limit }: PageQuery,
): Promise<Paginated<PostDTO>> {
  const rows = await prisma.post.findMany({
    where: { authorId, parentId: null, deletedAt: null, ...keysetWhere(cursor, 'desc') },
    orderBy: keysetOrderBy('desc'),
    take: limit + 1,
    select: postSelect(viewerId),
  });
  return toPage(rows, limit, toPostDTO);
}

/**
 * GET /users/:username/replies: live replies, newest first, each with the post it answers. A
 * deleted parent shows as a tombstone and a hidden one as a placeholder, as in a thread.
 */
export async function listAuthorReplies(
  viewerId: string,
  authorId: string,
  { cursor, limit }: PageQuery,
): Promise<Paginated<UserReply>> {
  const select = postSelect(viewerId);
  const rows = await prisma.post.findMany({
    where: { authorId, parentId: { not: null }, deletedAt: null, ...keysetWhere(cursor, 'desc') },
    orderBy: keysetOrderBy('desc'),
    take: limit + 1,
    select: { ...select, parent: { select } },
  });
  return toPage(rows, limit, ({ parent, ...post }) => {
    // Unreachable: the query only matches rows with a `parentId`, which the foreign key resolves.
    if (!parent) throw new Error(`Reply ${post.id} has no parent`);
    return { post: toPostDTO(post), parent: toThreadPost(parent, viewerId) };
  });
}
