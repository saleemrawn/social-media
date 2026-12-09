import type { Me, Profile } from '@odin/shared';
import {
  CURRENT_USER_SELECT,
  USER_SUMMARY_SELECT,
  toCurrentUser,
  toUserSummary,
} from '../../core/userDto.js';
import { visibleProfileWhere } from '../../core/visibility.js';
import type { Prisma } from '../../generated/prisma/client.js';

/** At most one row: only whether the relation exists matters. */
const EXISTS = { take: 1 } as const;

/**
 * The columns a Profile needs, as seen by `viewerId`. Follow counts include every user whose
 * profile the viewer can see, private accounts too; `postCount` is every live post, replies
 * included.
 */
export function profileSelect(viewerId: string) {
  const visibleUser = visibleProfileWhere(viewerId);
  return {
    ...USER_SUMMARY_SELECT,
    bio: true,
    createdAt: true,
    followers: { where: { followerId: viewerId }, select: { followerId: true }, ...EXISTS },
    following: { where: { followingId: viewerId }, select: { followingId: true }, ...EXISTS },
    receivedFollowRequests: {
      where: { requesterId: viewerId },
      select: { requesterId: true },
      ...EXISTS,
    },
    blockedBy: { where: { blockerId: viewerId }, select: { blockerId: true }, ...EXISTS },
    _count: {
      select: {
        followers: { where: { follower: visibleUser } },
        following: { where: { following: visibleUser } },
        posts: { where: { deletedAt: null } },
      },
    },
  } satisfies Prisma.UserSelect;
}

export type ProfileRow = Prisma.UserGetPayload<{ select: ReturnType<typeof profileSelect> }>;

/** The relationship flags describe the viewer's side: "I follow them", "they follow me"… */
export function toProfile(row: ProfileRow): Profile {
  return {
    ...toUserSummary(row),
    bio: row.bio,
    createdAt: row.createdAt.toISOString(),
    followerCount: row._count.followers,
    followingCount: row._count.following,
    postCount: row._count.posts,
    relationship: {
      following: row.followers.length > 0,
      followedBy: row.following.length > 0,
      requested: row.receivedFollowRequests.length > 0,
      blocking: row.blockedBy.length > 0,
    },
  };
}

/** Selects exactly the columns `toMe` needs. */
export const ME_SELECT = Object.freeze({
  ...CURRENT_USER_SELECT,
  bio: true,
} as const satisfies Prisma.UserSelect);

export type MeRow = Prisma.UserGetPayload<{ select: typeof ME_SELECT }>;

export function toMe(row: MeRow): Me {
  return { ...toCurrentUser(row), bio: row.bio };
}
