import { faker } from '@faker-js/faker';
import type { Prisma } from '../../src/generated/prisma/client.js';
import type { SeedUser } from './users.js';
import { dateAfter, pairKey, pickSome } from './utils.js';

export interface GraphVolumes {
  fixedUsernames: readonly string[];
  blockCount: number;
  minFollowsPerUser: number;
  maxFollowsPerUser: number;
  /** Chance that following a private account is still a pending request rather than accepted. */
  pendingRequestRatio: number;
}

export type SeedFollow = Prisma.FollowCreateManyInput & {
  createdAt: Date;
  /** True when the target is private, so the follow came from an accepted request. */
  wasAccepted: boolean;
};
export type SeedFollowRequest = Prisma.FollowRequestCreateManyInput & { createdAt: Date };

export interface SeedGraph {
  blocks: Prisma.BlockCreateManyInput[];
  follows: SeedFollow[];
  followRequests: SeedFollowRequest[];
  /** Spec 5.1: author active, no block either way, and author public, self or followed. */
  canSee: (viewerId: string, authorId: string) => boolean;
}

function laterOf(a: SeedUser, b: SeedUser): Date {
  return a.createdAt > b.createdAt ? a.createdAt : b.createdAt;
}

function buildBlocks(candidates: readonly SeedUser[], count: number) {
  const blocked = new Set<string>();
  const blocks: Prisma.BlockCreateManyInput[] = [];
  while (blocks.length < count && candidates.length > 1) {
    const [blocker, target] = faker.helpers.arrayElements(candidates, 2);
    if (!blocker || !target || blocked.has(pairKey(blocker.id, target.id))) continue;
    blocked.add(pairKey(blocker.id, target.id)).add(pairKey(target.id, blocker.id));
    blocks.push({
      blockerId: blocker.id,
      blockedId: target.id,
      createdAt: dateAfter(laterOf(blocker, target)),
    });
  }
  return { blocks, blocked };
}

export function buildGraph(users: readonly SeedUser[], volumes: GraphVolumes): SeedGraph {
  const byId = new Map(users.map((u) => [u.id, u]));
  const fixed = new Set(volumes.fixedUsernames);
  const active = users.filter((u) => !u.deactivatedAt);
  // Fixed accounts are never blocked and never related to each other, so E2E flows start clean.
  const { blocks, blocked } = buildBlocks(
    active.filter((u) => !fixed.has(u.username)),
    volumes.blockCount,
  );

  const follows: SeedFollow[] = [];
  const followRequests: SeedFollowRequest[] = [];
  for (const follower of active) {
    const targets = active.filter(
      (t) =>
        t.id !== follower.id &&
        !blocked.has(pairKey(follower.id, t.id)) &&
        !(fixed.has(follower.username) && fixed.has(t.username)),
    );
    for (const target of pickSome(targets, volumes.minFollowsPerUser, volumes.maxFollowsPerUser)) {
      const edge = { createdAt: dateAfter(laterOf(follower, target)) };
      if (target.isPrivate && faker.datatype.boolean(volumes.pendingRequestRatio)) {
        followRequests.push({ ...edge, requesterId: follower.id, targetId: target.id });
      } else {
        follows.push({
          ...edge,
          followerId: follower.id,
          followingId: target.id,
          wasAccepted: Boolean(target.isPrivate),
        });
      }
    }
  }

  const following = new Set(follows.map((f) => pairKey(f.followerId, f.followingId)));
  const canSee = (viewerId: string, authorId: string): boolean => {
    const author = byId.get(authorId);
    if (!author || author.deactivatedAt || blocked.has(pairKey(viewerId, authorId))) return false;
    return !author.isPrivate || viewerId === authorId || following.has(pairKey(viewerId, authorId));
  };

  return { blocks, follows, followRequests, canSee };
}
