import { faker } from '@faker-js/faker';
import type { Prisma } from '../../src/generated/prisma/client.js';
import { TOPICS, assertValidContent } from './content/index.js';
import type { SeedGraph } from './graph.js';
import type { SeedUser } from './users.js';
import { dateAfter, pickSome } from './utils.js';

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

/** Hands out its items in order, each once. */
interface Deck<T> {
  hasNext: () => boolean;
  next: () => T;
}

function createDeck<T>(items: readonly T[]): Deck<T> {
  let index = 0;
  return {
    hasNext: () => index < items.length,
    next: () => {
      const item = items[index];
      if (item === undefined) throw new Error('The deck is empty');
      index += 1;
      return item;
    },
  };
}

/** Every topic's posts in one shuffled deck, each with its topic's shuffled replies. */
function dealContent() {
  const entries = TOPICS.flatMap((topic) => {
    const replies = createDeck(faker.helpers.shuffle(topic.replies));
    return topic.posts.map((text) => ({ text, replies }));
  });
  return createDeck(faker.helpers.shuffle(entries));
}

/** Each post's content, once; a user draws no more once the bank is used up. */
function buildTopLevelPosts(
  users: readonly SeedUser[],
  volumes: PostVolumes,
  repliesFor: Map<string, Deck<string>>,
): SeedPost[] {
  const deck = dealContent();
  const posts: SeedPost[] = [];
  for (const author of users) {
    const count = faker.number.int({ min: 0, max: volumes.maxTopLevelPostsPerUser });
    for (let i = 0; i < count && deck.hasNext(); i += 1) {
      const { text, replies } = deck.next();
      const post: SeedPost = {
        id: faker.string.uuid(),
        authorId: author.id,
        content: text,
        createdAt: faker.date.recent({ days: volumes.historyDays }),
        depth: 0,
      };
      repliesFor.set(post.id, replies);
      posts.push(post);
    }
  }
  return posts;
}

/**
 * Replies 1–maxThreadDepth levels deep, each to a post the replier can see, with content from
 * the topic of the thread (`repliesFor`). A topic whose replies are used up takes no more.
 */
function buildReplies(
  topLevel: readonly SeedPost[],
  repliers: readonly SeedUser[],
  graph: SeedGraph,
  volumes: PostVolumes,
  repliesFor: Map<string, Deck<string>>,
): SeedPost[] {
  const posts = [...topLevel];
  const replies: SeedPost[] = [];
  for (let i = 0; i < volumes.replyCount; i += 1) {
    const replier = faker.helpers.arrayElement(repliers);
    const parents = posts.filter(
      (p) =>
        p.depth < volumes.maxThreadDepth &&
        graph.canSee(replier.id, p.authorId) &&
        repliesFor.get(p.id)?.hasNext(),
    );
    if (parents.length === 0) continue;
    const parent = faker.helpers.arrayElement(parents);
    const topicReplies = repliesFor.get(parent.id);
    if (!topicReplies) continue;
    const reply: SeedPost = {
      id: faker.string.uuid(),
      authorId: replier.id,
      parentId: parent.id,
      rootId: parent.rootId ?? parent.id,
      content: topicReplies.next(),
      createdAt: dateAfter(parent.createdAt),
      depth: parent.depth + 1,
    };
    repliesFor.set(reply.id, topicReplies);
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
  assertValidContent(TOPICS);
  const active = users.filter((u) => !u.deactivatedAt);
  // Each post's topic replies, so a reply (and a reply to it) stays on its thread's topic.
  const repliesFor = new Map<string, Deck<string>>();
  const topLevel = buildTopLevelPosts(users, volumes, repliesFor);
  const replies = buildReplies(topLevel, active, graph, volumes, repliesFor);
  // Parents sort before their replies, so inserts never reference a missing row.
  const posts = withEditsAndDeletes([...topLevel, ...replies], volumes).sort(
    (a, b) => a.depth - b.depth,
  );
  const likes = buildLikes(posts, active, graph, volumes.maxLikesPerUser);
  return { posts, likes };
}
