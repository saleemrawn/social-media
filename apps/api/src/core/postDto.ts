import type { LikeResponse, PostDTO } from '@odin/shared';
import type { Prisma } from '../generated/prisma/client.js';
import { getStorage } from './storage/index.js';
import { USER_SUMMARY_SELECT, toUserSummary } from './userDto.js';
import { visibilitySelect, visibleProfileWhere, visibleUserWhere } from './visibility.js';

/** Whether `viewerId` liked the post: at most their own like row. */
function viewerLikeSelect(viewerId: string) {
  return { where: { userId: viewerId }, select: { userId: true }, take: 1 };
}

/**
 * `likeCount` counts likes from users whose profile the viewer can see (spec section 7): a like by
 * a private account still counts, as it does in their notifications.
 */
function visibleLikesCount(viewerId: string) {
  return { where: { user: visibleProfileWhere(viewerId) } };
}

/** A post's images, in the order they were sent (spec section 9). */
const POST_IMAGES_SELECT = {
  select: { id: true, key: true, width: true, height: true, alt: true },
  orderBy: { position: 'asc' },
} satisfies Prisma.Post$imagesArgs;

/**
 * The columns a PostDTO needs, as seen by `viewerId`. Counts skip what the viewer can't see: likes
 * by hidden users, and replies that are deleted or by authors whose content is hidden. The author
 * carries `visibilitySelect`, so a thread can check `canView` on it.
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
    author: { select: { ...USER_SUMMARY_SELECT, ...visibilitySelect(viewerId) } },
    images: POST_IMAGES_SELECT,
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

/** A deleted post keeps its place in a thread as a tombstone, without content or images (5.2). */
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
    images: deleted
      ? []
      : row.images.map(({ id, key, width, height, alt }) => ({
          id,
          url: getStorage().publicUrl(key),
          width,
          height,
          alt,
        })),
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
