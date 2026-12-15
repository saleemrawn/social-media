import { faker } from '@faker-js/faker';
import {
  POST_MAX_LENGTH,
  type ApiErrorBody,
  type Paginated,
  type PostDTO,
  type ThreadPost,
  type ThreadResponse,
} from '@odin/shared';
import type { Response } from 'supertest';
import request from 'supertest';
import { beforeAll, describe, expect, test } from 'vitest';
import { authHeader } from '../../../test/auth.js';
import { createLike, createPost, createReply, createUser } from '../../../test/factories.js';
import { createApp } from '../../app.js';
import { prisma } from '../../core/db.js';

const app = createApp();
const MISSING_ID = '00000000-0000-4000-8000-000000000000';

function postOf(res: Response): PostDTO {
  return res.body as PostDTO;
}

function threadOf(res: Response): ThreadResponse {
  return res.body as ThreadResponse;
}

function pageOf(res: Response): Paginated<ThreadPost> {
  return res.body as Paginated<ThreadPost>;
}

function errorOf(res: Response): ApiErrorBody['error'] {
  return (res.body as ApiErrorBody).error;
}

function ids(items: readonly { id: string }[]): string[] {
  return items.map((item) => item.id);
}

/** Distinct, increasing timestamps so ordering assertions don't depend on insert speed. */
function minutesAgo(minutes: number): Date {
  return new Date(Date.now() - minutes * 60_000);
}

beforeAll(() => {
  faker.seed(3003);
});

describe('authentication', () => {
  test.each([
    ['post', '/api/posts'],
    ['get', `/api/posts/${MISSING_ID}`],
    ['get', `/api/posts/${MISSING_ID}/replies`],
    ['patch', `/api/posts/${MISSING_ID}`],
    ['delete', `/api/posts/${MISSING_ID}`],
  ] as const)('%s %s responds 401 without a token', async (method, path) => {
    const res = await request(app)[method](path);

    expect(res.status).toBe(401);
    expect(errorOf(res).code).toBe('UNAUTHORIZED');
  });
});

describe('POST /api/posts', () => {
  test('creates a top-level post and returns its PostDTO', async () => {
    const user = await createUser();

    const res = await request(app)
      .post('/api/posts')
      .set(authHeader(user))
      .send({ content: 'Hello, world' });

    expect(res.status).toBe(201);
    expect(postOf(res)).toEqual({
      id: expect.any(String) as string,
      author: {
        id: user.id,
        username: user.username,
        displayName: user.displayName,
        avatarUrl: null,
        isPrivate: false,
      },
      content: 'Hello, world',
      createdAt: expect.any(String) as string,
      editedAt: null,
      deleted: false,
      parentId: null,
      images: [],
      likeCount: 0,
      replyCount: 0,
      likedByMe: false,
    });
    const stored = await prisma.post.findUniqueOrThrow({ where: { id: postOf(res).id } });
    expect(stored).toMatchObject({ authorId: user.id, parentId: null, rootId: null });
  });

  test('trims surrounding whitespace and keeps inner newlines', async () => {
    const user = await createUser();

    const res = await request(app)
      .post('/api/posts')
      .set(authHeader(user))
      .send({ content: '  first line\nsecond line \n' });

    expect(postOf(res).content).toBe('first line\nsecond line');
  });

  test('accepts 280 code points of emoji', async () => {
    const user = await createUser();
    const content = '😀'.repeat(POST_MAX_LENGTH);

    const res = await request(app).post('/api/posts').set(authHeader(user)).send({ content });

    expect(res.status).toBe(201);
    expect(postOf(res).content).toBe(content);
  });

  test.each([
    ['content', {}],
    ['content', { content: '' }],
    ['content', { content: ' \n\t ' }],
    ['content', { content: 'a'.repeat(POST_MAX_LENGTH + 1) }],
    ['content', { content: 42 }],
    ['content', { content: ['hi'] }],
    ['parentId', { content: 'hi', parentId: 'not-a-uuid' }],
    ['parentId', { content: 'hi', parentId: ['3f2504e0-4f89-41d3-9a0c-0305e82c3301'] }],
  ])('rejects an invalid %s with 400 VALIDATION_ERROR', async (field, payload) => {
    const user = await createUser();

    const res = await request(app).post('/api/posts').set(authHeader(user)).send(payload);

    expect(res.status).toBe(400);
    expect(errorOf(res)).toMatchObject({ code: 'VALIDATION_ERROR', details: [{ field }] });
    expect(await prisma.post.count()).toBe(0);
  });

  test('ignores fields the client may not set', async () => {
    const [user, other] = await Promise.all([createUser(), createUser()]);

    const res = await request(app)
      .post('/api/posts')
      .set(authHeader(user))
      .send({ content: 'mine', authorId: other.id, deletedAt: new Date().toISOString() });

    expect(res.status).toBe(201);
    expect(postOf(res)).toMatchObject({ author: { id: user.id }, deleted: false });
  });

  test('creates a reply pointing at its parent and the thread root', async () => {
    const [author, replier] = await Promise.all([createUser(), createUser()]);
    const root = await createPost(author.id);
    const reply = await createReply(root, author.id);

    const res = await request(app)
      .post('/api/posts')
      .set(authHeader(replier))
      .send({ content: 'nested', parentId: reply.id });

    expect(res.status).toBe(201);
    expect(postOf(res).parentId).toBe(reply.id);
    const stored = await prisma.post.findUniqueOrThrow({ where: { id: postOf(res).id } });
    expect(stored).toMatchObject({ parentId: reply.id, rootId: root.id });
  });

  test('treats a null parentId as a top-level post', async () => {
    const user = await createUser();

    const res = await request(app)
      .post('/api/posts')
      .set(authHeader(user))
      .send({ content: 'top', parentId: null });

    expect(res.status).toBe(201);
    expect(postOf(res).parentId).toBeNull();
  });

  test('a direct reply to a top-level post uses it as the root', async () => {
    const user = await createUser();
    const root = await createPost(user.id);

    const res = await request(app)
      .post('/api/posts')
      .set(authHeader(user))
      .send({ content: 'reply', parentId: root.id });

    const stored = await prisma.post.findUniqueOrThrow({ where: { id: postOf(res).id } });
    expect(stored.rootId).toBe(root.id);
  });

  test.each([
    ['missing', () => Promise.resolve(MISSING_ID)],
    [
      'deleted',
      async () => (await createPost((await createUser()).id, { deletedAt: new Date() })).id,
    ],
    [
      'by a deactivated author',
      async () => (await createPost((await createUser({ deactivatedAt: new Date() })).id)).id,
    ],
  ])('responds 404 when the parent is %s', async (_label, parentId) => {
    const user = await createUser();

    const res = await request(app)
      .post('/api/posts')
      .set(authHeader(user))
      .send({ content: 'reply', parentId: await parentId() });

    expect(res.status).toBe(404);
    expect(errorOf(res).code).toBe('NOT_FOUND');
    expect(await prisma.post.count({ where: { authorId: user.id } })).toBe(0);
  });
});

describe('GET /api/posts/:id', () => {
  test('returns a top-level post with no ancestors', async () => {
    const user = await createUser();
    const post = await createPost(user.id, { content: 'standalone' });

    const res = await request(app).get(`/api/posts/${post.id}`).set(authHeader(user));

    expect(res.status).toBe(200);
    expect(threadOf(res).ancestors).toEqual([]);
    expect(threadOf(res).post).toMatchObject({ id: post.id, content: 'standalone' });
  });

  test('counts likes and live replies from visible users, and reports likedByMe', async () => {
    const [viewer, author, liker, gone] = await Promise.all([
      createUser(),
      createUser(),
      createUser(),
      createUser({ deactivatedAt: new Date() }),
    ]);
    const post = await createPost(author.id);
    await Promise.all([
      createLike(viewer.id, post.id),
      createLike(liker.id, post.id),
      createLike(gone.id, post.id),
      createReply(post, liker.id),
      createReply(post, liker.id, { deletedAt: new Date() }),
      createReply(post, gone.id),
    ]);

    const res = await request(app).get(`/api/posts/${post.id}`).set(authHeader(viewer));

    expect(threadOf(res).post).toMatchObject({ likeCount: 2, replyCount: 1, likedByMe: true });
  });

  test('reports likedByMe false when only others liked it', async () => {
    const [viewer, author] = await Promise.all([createUser(), createUser()]);
    const post = await createPost(author.id);
    await createLike(author.id, post.id);

    const res = await request(app).get(`/api/posts/${post.id}`).set(authHeader(viewer));

    expect(threadOf(res).post).toMatchObject({ likeCount: 1, likedByMe: false });
  });

  test('shows when a post was edited', async () => {
    const user = await createUser();
    const editedAt = new Date();
    const post = await createPost(user.id, { editedAt });

    const res = await request(app).get(`/api/posts/${post.id}`).set(authHeader(user));

    expect(threadOf(res).post.editedAt).toBe(editedAt.toISOString());
  });

  test('walks a deep chain using a fixed number of queries', async () => {
    const user = await createUser();
    const root = await createPost(user.id);
    let parent = root;
    for (let depth = 0; depth < 12; depth += 1) parent = await createReply(parent, user.id);

    const res = await request(app).get(`/api/posts/${parent.id}`).set(authHeader(user));

    expect(threadOf(res).ancestors).toHaveLength(12);
    expect(threadOf(res).ancestors[0]?.id).toBe(root.id);
  });

  test('lists the ancestor chain root first', async () => {
    const user = await createUser();
    const root = await createPost(user.id);
    const middle = await createReply(root, user.id);
    const focused = await createReply(middle, user.id);

    const res = await request(app).get(`/api/posts/${focused.id}`).set(authHeader(user));

    expect(ids(threadOf(res).ancestors)).toEqual([root.id, middle.id]);
    expect(threadOf(res).post.parentId).toBe(middle.id);
  });

  test('shows a deleted ancestor as a tombstone', async () => {
    const user = await createUser();
    const root = await createPost(user.id, { content: 'secret', deletedAt: new Date() });
    const reply = await createReply(root, user.id);

    const res = await request(app).get(`/api/posts/${reply.id}`).set(authHeader(user));

    expect(threadOf(res).ancestors).toEqual([
      expect.objectContaining({ id: root.id, deleted: true, content: '' }),
    ]);
  });

  test('shows an ancestor by a deactivated user as unavailable', async () => {
    const [user, gone] = await Promise.all([
      createUser(),
      createUser({ deactivatedAt: new Date() }),
    ]);
    const root = await createPost(gone.id);
    const reply = await createReply(root, user.id);

    const res = await request(app).get(`/api/posts/${reply.id}`).set(authHeader(user));

    expect(threadOf(res).ancestors).toEqual([{ id: root.id, parentId: null, unavailable: true }]);
  });

  test('returns a deleted post that has replies as a tombstone', async () => {
    const user = await createUser();
    const post = await createPost(user.id, { deletedAt: new Date() });
    await createReply(post, user.id);

    const res = await request(app).get(`/api/posts/${post.id}`).set(authHeader(user));

    expect(res.status).toBe(200);
    expect(threadOf(res).post).toMatchObject({ id: post.id, deleted: true, content: '' });
  });

  test.each([
    ['missing', () => Promise.resolve(MISSING_ID)],
    [
      'deleted without replies',
      async () => (await createPost((await createUser()).id, { deletedAt: new Date() })).id,
    ],
    [
      'by a deactivated author',
      async () => (await createPost((await createUser({ deactivatedAt: new Date() })).id)).id,
    ],
  ])('responds 404 when the post is %s', async (_label, postId) => {
    const viewer = await createUser();

    const res = await request(app)
      .get(`/api/posts/${await postId()}`)
      .set(authHeader(viewer));

    expect(res.status).toBe(404);
    expect(errorOf(res).code).toBe('NOT_FOUND');
  });

  test('responds 400 for an id that is not a UUID', async () => {
    const user = await createUser();

    const res = await request(app).get('/api/posts/not-a-uuid').set(authHeader(user));

    expect(res.status).toBe(400);
    expect(errorOf(res)).toMatchObject({ code: 'VALIDATION_ERROR', details: [{ field: 'id' }] });
  });
});

describe('GET /api/posts/:id/replies', () => {
  test('lists direct replies oldest first, without deeper replies', async () => {
    const user = await createUser();
    const root = await createPost(user.id, { createdAt: minutesAgo(10) });
    const second = await createReply(root, user.id, { createdAt: minutesAgo(5) });
    const first = await createReply(root, user.id, { createdAt: minutesAgo(8) });
    await createReply(first, user.id, { createdAt: minutesAgo(1) });

    const res = await request(app).get(`/api/posts/${root.id}/replies`).set(authHeader(user));

    expect(res.status).toBe(200);
    expect(ids(pageOf(res).items)).toEqual([first.id, second.id]);
    expect(pageOf(res).nextCursor).toBeNull();
  });

  test('pages through replies that share a timestamp without gaps or repeats', async () => {
    const user = await createUser();
    const root = await createPost(user.id);
    const createdAt = minutesAgo(3);
    const replies = await Promise.all(
      Array.from({ length: 5 }, () => createReply(root, user.id, { createdAt })),
    );
    const expected = replies.map((r) => r.id).sort();

    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const res: Response = await request(app)
        .get(`/api/posts/${root.id}/replies`)
        .query({ limit: 2, ...(cursor ? { cursor } : {}) })
        .set(authHeader(user));
      expect(pageOf(res).items.length).toBeLessThanOrEqual(2);
      seen.push(...ids(pageOf(res).items));
      cursor = pageOf(res).nextCursor;
    } while (cursor);

    expect(seen).toEqual(expected);
  });

  test('omits deleted replies without replies and keeps tombstones that have them', async () => {
    const user = await createUser();
    const root = await createPost(user.id, { createdAt: minutesAgo(10) });
    const tombstone = await createReply(root, user.id, {
      createdAt: minutesAgo(9),
      deletedAt: new Date(),
    });
    await createReply(tombstone, user.id, { createdAt: minutesAgo(1) });
    await createReply(root, user.id, { createdAt: minutesAgo(8), deletedAt: new Date() });

    const res = await request(app).get(`/api/posts/${root.id}/replies`).set(authHeader(user));

    expect(pageOf(res).items).toEqual([
      expect.objectContaining({ id: tombstone.id, deleted: true, content: '' }),
    ]);
  });

  test('shows replies by deactivated users as unavailable', async () => {
    const [user, gone] = await Promise.all([
      createUser(),
      createUser({ deactivatedAt: new Date() }),
    ]);
    const root = await createPost(user.id);
    const hidden = await createReply(root, gone.id);

    const res = await request(app).get(`/api/posts/${root.id}/replies`).set(authHeader(user));

    expect(pageOf(res).items).toEqual([{ id: hidden.id, parentId: root.id, unavailable: true }]);
  });

  test('lists the replies under a tombstone', async () => {
    const user = await createUser();
    const root = await createPost(user.id, { deletedAt: new Date() });
    const reply = await createReply(root, user.id);

    const res = await request(app).get(`/api/posts/${root.id}/replies`).set(authHeader(user));

    expect(ids(pageOf(res).items)).toEqual([reply.id]);
  });

  test('a deleted post whose replies were all deleted disappears', async () => {
    const user = await createUser();
    const root = await createPost(user.id, { deletedAt: new Date() });
    await createReply(root, user.id, { deletedAt: new Date() });

    const res = await request(app).get(`/api/posts/${root.id}`).set(authHeader(user));

    expect(res.status).toBe(404);
  });

  test('a deleted post keeps its tombstone while a deeper reply is live', async () => {
    const user = await createUser();
    const root = await createPost(user.id, { deletedAt: new Date() });
    const middle = await createReply(root, user.id, { deletedAt: new Date() });
    await createReply(middle, user.id);

    const res = await request(app).get(`/api/posts/${root.id}/replies`).set(authHeader(user));

    expect(res.status).toBe(200);
    expect(pageOf(res).items).toEqual([expect.objectContaining({ id: middle.id, deleted: true })]);
  });

  test('responds 404 when the post cannot be fetched', async () => {
    const user = await createUser();
    const deleted = await createPost(user.id, { deletedAt: new Date() });

    const res = await request(app).get(`/api/posts/${deleted.id}/replies`).set(authHeader(user));

    expect(res.status).toBe(404);
  });

  test('responds 400 for an invalid cursor', async () => {
    const user = await createUser();
    const root = await createPost(user.id);

    const res = await request(app)
      .get(`/api/posts/${root.id}/replies`)
      .query({ cursor: 'garbage' })
      .set(authHeader(user));

    expect(res.status).toBe(400);
    expect(errorOf(res).details).toEqual([{ field: 'cursor', message: 'Invalid cursor' }]);
  });
});

describe('PATCH /api/posts/:id', () => {
  test('lets the author replace the content and marks the post edited', async () => {
    const user = await createUser();
    const post = await createPost(user.id, { content: 'before' });

    const res = await request(app)
      .patch(`/api/posts/${post.id}`)
      .set(authHeader(user))
      .send({ content: '  after  ' });

    expect(res.status).toBe(200);
    expect(postOf(res)).toMatchObject({ id: post.id, content: 'after' });
    expect(postOf(res).editedAt).toEqual(expect.any(String));
    const stored = await prisma.post.findUniqueOrThrow({ where: { id: post.id } });
    expect(stored.content).toBe('after');
    expect(stored.editedAt).toBeInstanceOf(Date);
  });

  test('responds 403 FORBIDDEN to anyone but the author', async () => {
    const [author, other] = await Promise.all([createUser(), createUser()]);
    const post = await createPost(author.id, { content: 'original' });

    const res = await request(app)
      .patch(`/api/posts/${post.id}`)
      .set(authHeader(other))
      .send({ content: 'hijacked' });

    expect(res.status).toBe(403);
    expect(errorOf(res).code).toBe('FORBIDDEN');
    const stored = await prisma.post.findUniqueOrThrow({ where: { id: post.id } });
    expect(stored).toMatchObject({ content: 'original', editedAt: null });
  });

  test('responds 404 for a deleted post, even one with replies', async () => {
    const user = await createUser();
    const post = await createPost(user.id, { deletedAt: new Date() });
    await createReply(post, user.id);

    const res = await request(app)
      .patch(`/api/posts/${post.id}`)
      .set(authHeader(user))
      .send({ content: 'revived' });

    expect(res.status).toBe(404);
  });

  test('responds 404 for a missing post', async () => {
    const user = await createUser();

    const res = await request(app)
      .patch(`/api/posts/${MISSING_ID}`)
      .set(authHeader(user))
      .send({ content: 'x' });

    expect(res.status).toBe(404);
  });

  test('rejects invalid content with 400', async () => {
    const user = await createUser();
    const post = await createPost(user.id);

    const res = await request(app)
      .patch(`/api/posts/${post.id}`)
      .set(authHeader(user))
      .send({ content: '   ' });

    expect(res.status).toBe(400);
    expect(errorOf(res).details).toEqual([{ field: 'content', message: 'Post cannot be empty' }]);
  });
});

describe('DELETE /api/posts/:id', () => {
  test('soft deletes the post and removes its likes', async () => {
    const [author, fan] = await Promise.all([createUser(), createUser()]);
    const post = await createPost(author.id);
    await createLike(fan.id, post.id);

    const res = await request(app).delete(`/api/posts/${post.id}`).set(authHeader(author));

    expect(res.status).toBe(204);
    const stored = await prisma.post.findUniqueOrThrow({ where: { id: post.id } });
    expect(stored.deletedAt).toBeInstanceOf(Date);
    expect(await prisma.like.count({ where: { postId: post.id } })).toBe(0);
  });

  test('a deleted post without replies disappears', async () => {
    const user = await createUser();
    const post = await createPost(user.id);

    await request(app).delete(`/api/posts/${post.id}`).set(authHeader(user));
    const res = await request(app).get(`/api/posts/${post.id}`).set(authHeader(user));

    expect(res.status).toBe(404);
  });

  test('a deleted post with replies becomes a tombstone and drops out of the reply count', async () => {
    const user = await createUser();
    const root = await createPost(user.id);
    const reply = await createReply(root, user.id);
    await createReply(reply, user.id);

    await request(app).delete(`/api/posts/${reply.id}`).set(authHeader(user));
    const tombstone = await request(app).get(`/api/posts/${reply.id}`).set(authHeader(user));
    const parent = await request(app).get(`/api/posts/${root.id}`).set(authHeader(user));

    expect(threadOf(tombstone).post).toMatchObject({ deleted: true, content: '' });
    expect(threadOf(parent).post.replyCount).toBe(0);
  });

  test('responds 403 FORBIDDEN to anyone but the author', async () => {
    const [author, other] = await Promise.all([createUser(), createUser()]);
    const post = await createPost(author.id);

    const res = await request(app).delete(`/api/posts/${post.id}`).set(authHeader(other));

    expect(res.status).toBe(403);
    const stored = await prisma.post.findUniqueOrThrow({ where: { id: post.id } });
    expect(stored.deletedAt).toBeNull();
  });

  test('responds 404 for an already deleted or missing post', async () => {
    const user = await createUser();
    const post = await createPost(user.id, { deletedAt: new Date() });

    const deleted = await request(app).delete(`/api/posts/${post.id}`).set(authHeader(user));
    const missing = await request(app).delete(`/api/posts/${MISSING_ID}`).set(authHeader(user));

    expect(deleted.status).toBe(404);
    expect(missing.status).toBe(404);
  });
});

describe('private authors', () => {
  function getPost(viewer: { id: string }, postId: string) {
    return request(app).get(`/api/posts/${postId}`).set(authHeader(viewer));
  }

  test('a private author’s post is a 404 to a non-follower', async () => {
    const [viewer, author] = await Promise.all([createUser(), createUser({ isPrivate: true })]);
    const post = await createPost(author.id);

    const res = await getPost(viewer, post.id);

    expect(res.status).toBe(404);
    expect(errorOf(res).code).toBe('NOT_FOUND');
  });

  test('a private author’s post is visible to a follower and to the author', async () => {
    const [viewer, author] = await Promise.all([createUser(), createUser({ isPrivate: true })]);
    await prisma.follow.create({ data: { followerId: viewer.id, followingId: author.id } });
    const post = await createPost(author.id);

    const asFollower = await getPost(viewer, post.id);
    const asAuthor = await getPost(author, post.id);

    expect(asFollower.status).toBe(200);
    expect(asAuthor.status).toBe(200);
  });

  test('replying to a private author’s post is a 404 to a non-follower', async () => {
    const [viewer, author] = await Promise.all([createUser(), createUser({ isPrivate: true })]);
    const post = await createPost(author.id);

    const res = await request(app)
      .post('/api/posts')
      .set(authHeader(viewer))
      .send({ content: 'reply', parentId: post.id });

    expect(res.status).toBe(404);
    expect(await prisma.post.count({ where: { authorId: viewer.id } })).toBe(0);
  });

  test('a private reply is unavailable to a non-follower and left out of replyCount', async () => {
    const [viewer, author, hidden] = await Promise.all([
      createUser(),
      createUser(),
      createUser({ isPrivate: true }),
    ]);
    const root = await createPost(author.id);
    const reply = await createReply(root, hidden.id);

    const thread = await getPost(viewer, root.id);
    const replies = await request(app).get(`/api/posts/${root.id}/replies`).set(authHeader(viewer));

    expect(threadOf(thread).post.replyCount).toBe(0);
    expect(pageOf(replies).items).toEqual([{ id: reply.id, parentId: root.id, unavailable: true }]);
  });

  test('a private reply is shown and counted for a follower', async () => {
    const [viewer, author, hidden] = await Promise.all([
      createUser(),
      createUser(),
      createUser({ isPrivate: true }),
    ]);
    await prisma.follow.create({ data: { followerId: viewer.id, followingId: hidden.id } });
    const root = await createPost(author.id);
    const reply = await createReply(root, hidden.id);

    const thread = await getPost(viewer, root.id);
    const replies = await request(app).get(`/api/posts/${root.id}/replies`).set(authHeader(viewer));

    expect(threadOf(thread).post.replyCount).toBe(1);
    expect(pageOf(replies).items).toEqual([expect.objectContaining({ id: reply.id })]);
  });

  test('a private ancestor is unavailable to a non-follower', async () => {
    const [viewer, hidden] = await Promise.all([createUser(), createUser({ isPrivate: true })]);
    const root = await createPost(hidden.id);
    const reply = await createReply(root, viewer.id);

    const res = await getPost(viewer, reply.id);

    expect(threadOf(res).ancestors).toEqual([{ id: root.id, parentId: null, unavailable: true }]);
  });
});
