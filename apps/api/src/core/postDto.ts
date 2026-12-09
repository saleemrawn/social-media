import type { PostDTO } from '@odin/shared';
import type { Prisma } from '../generated/prisma/client.js';
import { USER_SUMMARY_SELECT, toUserSummary } from './userDto.js';
import { visibleUserWhere } from './visibility.js';

/**
 * The columns a PostDTO needs, as seen by `viewerId`. Counts skip content the viewer can't see:
 * likes by hidden users, and replies that are deleted or by hidden authors.
 *
 * It lives in core, not in the posts feature, because features that posts itself calls (such as
 * notifications) also return PostDTOs.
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
