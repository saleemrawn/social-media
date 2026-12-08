import { faker } from '@faker-js/faker';
import { POST_MAX_LENGTH } from '@odin/shared';
import type { Prisma } from '../../src/generated/prisma/client.js';
import type { SeedGraph } from './graph.js';
import type { SeedUser } from './users.js';
import { dateAfter, pickSome, truncateCodePoints } from './utils.js';

export interface PostVolumes {
  historyDays: number;
  maxTopLevelPostsPerUser: number;
  replyCount: number;
  maxThreadDepth: number;
  editedRatio: number;
  tombstoneCount: number;
  maxLikesPerUser: number;
}

export type SeedPost = Prisma.PostCreateManyInput & {
  id: string;
  authorId: string;
  createdAt: Date;
  /** 0 for a top-level post, 1 for a direct reply, and so on. */
  depth: number;
};
export type SeedLike = Prisma.LikeCreateManyInput & { createdAt: Date };

function content(): string {
  const sentences = faker.lorem.sentences(faker.number.int({ min: 1, max: 4 }));
  return truncateCodePoints(sentences, POST_MAX_LENGTH);
}

function buildTopLevelPosts(users: readonly SeedUser[], volumes: PostVolumes): SeedPost[] {
  return users.flatMap((author) =>
    Array.from(
      { length: faker.number.int({ min: 0, max: volumes.maxTopLevelPostsPerUser }) },
      () => ({
        id: faker.string.uuid(),
        authorId: author.id,
        content: content(),
        createdAt: faker.date.recent({ days: volumes.historyDays }),
        depth: 0,
      }),
    ),
  );
}

/** Replies 1–maxThreadDepth levels deep, each to a post the replier can see. */
function buildReplies(
  topLevel: readonly SeedPost[],
  repliers: readonly SeedUser[],
  graph: SeedGraph,
  volumes: PostVolumes,
): SeedPost[] {
  const posts = [...topLevel];
  const replies: SeedPost[] = [];
  for (let i = 0; i < volumes.replyCount; i += 1) {
    const replier = faker.helpers.arrayElement(repliers);
    const parents = posts.filter(
      (p) => p.depth < volumes.maxThreadDepth && graph.canSee(replier.id, p.authorId),
    );
    if (parents.length === 0) continue;
    const parent = faker.helpers.arrayElement(parents);
    const reply: SeedPost = {
      id: faker.string.uuid(),
      authorId: replier.id,
      parentId: parent.id,
      rootId: parent.rootId ?? parent.id,
      content: content(),
      createdAt: dateAfter(parent.createdAt),
      depth: parent.depth + 1,
    };
    posts.push(reply);
    replies.push(reply);
  }
  return replies;
}

/** Marks a few edited posts and turns a few replied-to posts into tombstones. */
function withEditsAndDeletes(posts: readonly SeedPost[], volumes: PostVolumes): SeedPost[] {
  const latestReplyAt = new Map<string, Date>();
  for (const post of posts) {
    if (!post.parentId) continue;
    const current = latestReplyAt.get(post.parentId);
    if (!current || post.createdAt > current) latestReplyAt.set(post.parentId, post.createdAt);
  }
  const tombstoneIds = new Set(
    faker.helpers.arrayElements([...latestReplyAt.keys()], volumes.tombstoneCount),
  );

  return posts.map((post) => {
    const repliedAt = latestReplyAt.get(post.id);
    if (tombstoneIds.has(post.id) && repliedAt) return { ...post, deletedAt: dateAfter(repliedAt) };
    if (faker.datatype.boolean(volumes.editedRatio)) {
      return { ...post, editedAt: dateAfter(post.createdAt) };
    }
    return post;
  });
}

function buildLikes(
  posts: readonly SeedPost[],
  likers: readonly SeedUser[],
  graph: SeedGraph,
  maxLikesPerUser: number,
): SeedLike[] {
  const likeable = posts.filter((p) => !p.deletedAt);
  return likers.flatMap((liker) =>
    pickSome(
      likeable.filter((p) => p.authorId !== liker.id && graph.canSee(liker.id, p.authorId)),
      0,
      maxLikesPerUser,
    ).map((post) => ({ userId: liker.id, postId: post.id, createdAt: dateAfter(post.createdAt) })),
  );
}

export function buildPosts(users: readonly SeedUser[], graph: SeedGraph, volumes: PostVolumes) {
  const active = users.filter((u) => !u.deactivatedAt);
  const topLevel = buildTopLevelPosts(users, volumes);
  const replies = buildReplies(topLevel, active, graph, volumes);
  // Parents sort before their replies, so inserts never reference a missing row.
  const posts = withEditsAndDeletes([...topLevel, ...replies], volumes).sort(
    (a, b) => a.depth - b.depth,
  );
  const likes = buildLikes(posts, active, graph, volumes.maxLikesPerUser);
  return { posts, likes };
}
