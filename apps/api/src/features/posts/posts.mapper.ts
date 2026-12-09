import type { PostDTO, ThreadPost } from '@odin/shared';
import { USER_SUMMARY_SELECT, toUserSummary } from '../../core/userDto.js';
import { canView, visibleUserWhere } from '../../core/visibility.js';
import type { Prisma } from '../../generated/prisma/client.js';

/**
 * The columns a PostDTO needs, as seen by `viewerId`. Counts skip content the viewer can't see:
 * likes by hidden users, and replies that are deleted or by hidden authors.
 */
export function postSelect(viewerId: string) {
  const visibleUser = visibleUserWhere(viewerId);
  return {
    id: true,
    content: true,
    parentId: true,
    createdAt: true,
    editedAt: true,
    deletedAt: true,
    author: { select: { ...USER_SUMMARY_SELECT, deactivatedAt: true } },
    likes: { where: { userId: viewerId }, select: { userId: true }, take: 1 },
    _count: {
      select: {
        likes: { where: { user: visibleUser } },
        replies: { where: { deletedAt: null, author: visibleUser } },
      },
    },
  } satisfies Prisma.PostSelect;
}

export type PostRow = Prisma.PostGetPayload<{ select: ReturnType<typeof postSelect> }>;

/** A deleted post keeps its place in a thread as a tombstone, without its content (spec 5.2). */
export function toPostDTO(row: PostRow): PostDTO {
  const deleted = row.deletedAt !== null;
  return {
    id: row.id,
    author: toUserSummary(row.author),
    content: deleted ? '' : row.content,
    createdAt: row.createdAt.toISOString(),
    editedAt: row.editedAt?.toISOString() ?? null,
    deleted,
    parentId: row.parentId,
    likeCount: row._count.likes,
    replyCount: row._count.replies,
    likedByMe: row.likes.length > 0,
  };
}

/** Inside a thread, a post the viewer can't see becomes an "unavailable" placeholder (spec 5.1). */
export function toThreadPost(row: PostRow, viewerId: string): ThreadPost {
  if (canView(viewerId, row.author)) return toPostDTO(row);
  return { id: row.id, parentId: row.parentId, unavailable: true };
}
