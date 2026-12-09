import type { Paginated, ThreadPost, ThreadResponse } from '@odin/shared';
import { prisma } from '../../core/db.js';
import { keysetOrderBy, keysetWhere, toPage, type PageQuery } from '../../core/pagination.js';
import { postSelect, toPostDTO, type PostRow } from '../../core/postDto.js';
import { toThreadPost } from './posts.mapper.js';
import { SHOWN_IN_THREAD_WHERE, fetchablePostWhere, postNotFound } from './posts.queries.js';

async function findFetchablePost(viewerId: string, postId: string): Promise<PostRow> {
  const row = await prisma.post.findFirst({
    where: { id: postId, ...fetchablePostWhere(viewerId) },
    select: postSelect(viewerId),
  });
  if (!row) throw postNotFound();
  return row;
}

/** The ids above `postId` in its thread, root first, in one query however deep the chain is. */
async function ancestorIdsOf(postId: string): Promise<string[]> {
  const rows = await prisma.$queryRaw<{ id: string }[]>`
    WITH RECURSIVE chain AS (
      SELECT "id", "parentId", 0 AS depth FROM "Post" WHERE "id" = ${postId}::uuid
      UNION ALL
      SELECT p."id", p."parentId", chain.depth + 1
      FROM "Post" p JOIN chain ON p."id" = chain."parentId"
    )
    SELECT "id" FROM chain WHERE depth > 0 ORDER BY depth DESC`;
  return rows.map((row) => row.id);
}

/** The ancestor chain, root first. Deleted ancestors show as tombstones, hidden ones as placeholders. */
async function ancestorsOf(viewerId: string, post: PostRow): Promise<ThreadPost[]> {
  if (!post.parentId) return [];
  const ids = await ancestorIdsOf(post.id);
  const rows = await prisma.post.findMany({
    where: { id: { in: ids } },
    select: postSelect(viewerId),
  });
  const byId = new Map(rows.map((row) => [row.id, row]));
  return ids.flatMap((id) => {
    const row = byId.get(id);
    return row ? [toThreadPost(row, viewerId)] : [];
  });
}

/** GET /posts/:id: the focused post and its ancestors (spec 5.2). */
export async function getThread(viewerId: string, postId: string): Promise<ThreadResponse> {
  const post = await findFetchablePost(viewerId, postId);
  return { post: toPostDTO(post), ancestors: await ancestorsOf(viewerId, post) };
}

/** GET /posts/:id/replies: direct replies, oldest first. Hidden authors become placeholders. */
export async function listReplies(
  viewerId: string,
  postId: string,
  { cursor, limit }: PageQuery,
): Promise<Paginated<ThreadPost>> {
  await findFetchablePost(viewerId, postId);
  const rows = await prisma.post.findMany({
    where: { parentId: postId, AND: [SHOWN_IN_THREAD_WHERE, keysetWhere(cursor, 'asc')] },
    orderBy: keysetOrderBy('asc'),
    take: limit + 1,
    select: postSelect(viewerId),
  });
  return toPage(rows, limit, (row) => toThreadPost(row, viewerId));
}
