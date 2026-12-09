import type { LikeResponse, PostDTO } from '@odin/shared';
import type { Prisma } from '../generated/prisma/client.js';
import { USER_SUMMARY_SELECT, toUserSummary } from './userDto.js';
import { visibleUserWhere } from './visibility.js';

/** Whether `viewerId` liked the post: at most their own like row. */
function viewerLikeSelect(viewerId: string) {
  return { where: { userId: viewerId }, select: { userId: true }, take: 1 };
}

/** `likeCount` counts only likes from users the viewer can see (spec section 7). */
function visibleLikesCount(viewerId: string) {
  return { where: { user: visibleUserWhere(viewerId) } };
}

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
    likes: viewerLikeSelect(viewerId),
    _count: {
      select: {
        likes: visibleLikesCount(viewerId),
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
    ...toLikeResponse(row),
    replyCount: row._count.replies,
  };
}

/** Just a post's like fields, for responses that report only its like state. */
export function likeStateSelect(viewerId: string) {
  return {
    likes: viewerLikeSelect(viewerId),
    _count: { select: { likes: visibleLikesCount(viewerId) } },
  } satisfies Prisma.PostSelect;
}

export type LikeStateRow = Prisma.PostGetPayload<{ select: ReturnType<typeof likeStateSelect> }>;

export function toLikeResponse(row: LikeStateRow): LikeResponse {
  return { likeCount: row._count.likes, likedByMe: row.likes.length > 0 };
}
