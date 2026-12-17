import { faker } from '@faker-js/faker';
import {
  POST_IMAGE_ALT_MAX_LENGTH,
  POST_MAX_IMAGES,
  type ApiErrorBody,
  type PostDTO,
  type UpdatePostRequest,
} from '@odin/shared';
import { existsSync } from 'node:fs';
import type { Response } from 'supertest';
import request from 'supertest';
import { afterEach, beforeAll, describe, expect, test } from 'vitest';
import { authHeader } from '../../../test/auth.js';
import { createPost, createUser } from '../../../test/factories.js';
import {
  diskPathOf,
  sendEdit,
  sendPost,
  storedFilesOf,
  testImage,
} from '../../../test/postImages.js';
import { exhaust, expectRateLimited } from '../../../test/rateLimit.js';
import { createApp } from '../../app.js';
import { config } from '../../core/config.js';
import { prisma } from '../../core/db.js';
import { getStorage, setStorage } from '../../core/storage/index.js';

// Editing a post's images (spec section 9). posts.test.ts covers editing the text alone.

const app = createApp();
const originalStorage = getStorage();
const IMAGES_CHANGED = "This post's images have changed. Reload and try again.";

interface User {
  id: string;
}

function postOf(res: Response): PostDTO {
  return res.body as PostDTO;
}

function errorOf(res: Response): ApiErrorBody['error'] {
  return (res.body as ApiErrorBody).error;
}

function altsOf(post: PostDTO): string[] {
  return post.images.map(({ alt }) => alt);
}

/** A post with one image per alt text. */
async function postWithImages(
  user: User,
  alts: readonly string[],
  content = 'Pictures',
): Promise<PostDTO> {
  const file = await testImage();
  const res = await sendPost(app, user, { content, images: alts.map(() => ({ file })), alt: alts });
  expect(res.status).toBe(201);
  return postOf(res);
}

/** The id of the post's image with this alt text. */
function idOf(post: PostDTO, alt: string): string {
  const image = post.images.find((candidate) => candidate.alt === alt);
  if (!image) throw new Error(`No image described "${alt}"`);
  return image.id;
}

function editJson(user: User, postId: string, edit: UpdatePostRequest) {
  return request(app).patch(`/api/posts/${postId}`).set(authHeader(user)).send(edit);
}

function positionsOf(postId: string) {
  return prisma.postImage
    .findMany({ where: { postId }, orderBy: { position: 'asc' } })
    .then((rows) => rows.map(({ position, alt }) => ({ position, alt })));
}

/** The post, its rows and its files are exactly what they were before the edit. */
async function expectUnchanged(user: User, post: PostDTO): Promise<void> {
  const res = await request(app).get(`/api/posts/${post.id}`).set(authHeader(user));
  expect((res.body as { post: PostDTO }).post).toEqual(post);
  expect(await storedFilesOf(user.id)).toHaveLength(post.images.length);
  for (const { url } of post.images) expect(existsSync(diskPathOf(url))).toBe(true);
}

beforeAll(() => {
  faker.seed(2203);
});

afterEach(() => {
  setStorage(originalStorage);
});

describe('PATCH /api/posts/:id with images', () => {
  test('a text-only edit keeps the images', async () => {
    const user = await createUser();
    const post = await postWithImages(user, ['one', 'two']);

    const res = await editJson(user, post.id, { content: 'Edited' });

    expect(res.status).toBe(200);
    expect(postOf(res)).toMatchObject({ content: 'Edited', images: post.images });
  });

  test('may empty the text of a post with images', async () => {
    const user = await createUser();
    const post = await postWithImages(user, ['one']);

    const res = await editJson(user, post.id, { content: '   ' });

    expect(res.status).toBe(200);
    expect(postOf(res).content).toBe('');
  });

  test('removes an image with its file and keeps the others in order', async () => {
    const user = await createUser();
    const post = await postWithImages(user, ['one', 'two', 'three']);

    const res = await editJson(user, post.id, {
      content: post.content,
      removeImages: [idOf(post, 'one')],
    });

    expect(res.status).toBe(200);
    expect(postOf(res).images).toEqual(post.images.slice(1));
    expect(postOf(res).editedAt).toEqual(expect.any(String));
    expect(await positionsOf(post.id)).toEqual([
      { position: 0, alt: 'two' },
      { position: 1, alt: 'three' },
    ]);
    expect(existsSync(diskPathOf(post.images[0]?.url ?? ''))).toBe(false);
    expect(await storedFilesOf(user.id)).toHaveLength(2);
  });

  test('removes every image of a post with text', async () => {
    const user = await createUser();
    const post = await postWithImages(user, ['one', 'two']);

    const res = await editJson(user, post.id, {
      content: 'Just text',
      removeImages: post.images.map(({ id }) => id),
    });

    expect(res.status).toBe(200);
    expect(postOf(res)).toMatchObject({ content: 'Just text', images: [] });
    expect(await storedFilesOf(user.id)).toEqual([]);
  });

  test('changes alt text, trimmed, and leaves the other images alone', async () => {
    const user = await createUser();
    const post = await postWithImages(user, ['one', 'two']);

    const res = await editJson(user, post.id, {
      content: post.content,
      describeImages: [{ id: idOf(post, 'two'), alt: '  Second  ' }],
    });

    expect(res.status).toBe(200);
    expect(postOf(res).images).toEqual([post.images[0], { ...post.images[1], alt: 'Second' }]);
  });

  test('clears alt text', async () => {
    const user = await createUser();
    const post = await postWithImages(user, ['one']);

    const res = await editJson(user, post.id, {
      content: post.content,
      describeImages: [{ id: idOf(post, 'one'), alt: '' }],
    });

    expect(altsOf(postOf(res))).toEqual(['']);
  });

  test('adds images after the ones already there', async () => {
    const user = await createUser();
    const post = await postWithImages(user, ['one']);

    const res = await sendEdit(app, user, post.id, {
      content: 'More',
      images: [{ file: await testImage('jpeg', 640, 480) }, { file: await testImage() }],
      alt: ['two', 'three'],
    });

    expect(res.status).toBe(200);
    expect(postOf(res).content).toBe('More');
    expect(altsOf(postOf(res))).toEqual(['one', 'two', 'three']);
    expect(postOf(res).images[1]).toMatchObject({ width: 640, height: 480 });
    for (const { url } of postOf(res).images) expect(existsSync(diskPathOf(url))).toBe(true);
  });

  test('adds an image to a post that had none, and then its text may be empty', async () => {
    const user = await createUser();
    const post = await createPost(user.id);

    const res = await sendEdit(app, user, post.id, {
      content: '',
      images: [{ file: await testImage() }],
    });

    expect(res.status).toBe(200);
    expect(postOf(res)).toMatchObject({ content: '', images: [{ alt: '' }] });
  });

  test('removes, describes and adds in one edit of a full post', async () => {
    const user = await createUser();
    const post = await postWithImages(user, ['one', 'two', 'three', 'four']);

    const res = await sendEdit(app, user, post.id, {
      content: 'All at once',
      removeImages: [idOf(post, 'one'), idOf(post, 'three')],
      describeImages: [{ id: idOf(post, 'four'), alt: 'fourth' }],
      images: [{ file: await testImage() }, { file: await testImage() }],
      alt: ['five', 'six'],
    });

    expect(res.status).toBe(200);
    expect(altsOf(postOf(res))).toEqual(['two', 'fourth', 'five', 'six']);
    expect((await positionsOf(post.id)).map(({ position }) => position)).toEqual([0, 1, 2, 3]);
    expect(await storedFilesOf(user.id)).toHaveLength(POST_MAX_IMAGES);
  });

  test('replaces every image', async () => {
    const user = await createUser();
    const post = await postWithImages(user, ['one', 'two'], '');

    const res = await sendEdit(app, user, post.id, {
      content: '',
      removeImages: post.images.map(({ id }) => id),
      images: [{ file: await testImage() }],
      alt: ['new'],
    });

    expect(res.status).toBe(200);
    expect(altsOf(postOf(res))).toEqual(['new']);
    expect(await storedFilesOf(user.id)).toHaveLength(1);
  });

  test('removes an image that is also described', async () => {
    const user = await createUser();
    const post = await postWithImages(user, ['one', 'two']);
    const id = idOf(post, 'one');

    const res = await editJson(user, post.id, {
      content: post.content,
      removeImages: [id],
      describeImages: [{ id, alt: 'still here?' }],
    });

    expect(altsOf(postOf(res))).toEqual(['two']);
  });

  test('still saves when the removed files cannot be deleted', async () => {
    const user = await createUser();
    const post = await postWithImages(user, ['one']);
    setStorage({
      ...originalStorage,
      deleteObject: () => Promise.reject(new Error('bucket unavailable')),
    });

    const res = await editJson(user, post.id, {
      content: 'Text',
      removeImages: [idOf(post, 'one')],
    });

    expect(res.status).toBe(200);
    expect(postOf(res).images).toEqual([]);
  });
});

describe('PATCH /api/posts/:id image validation', () => {
  test('refuses to pass four images', async () => {
    const user = await createUser();
    const post = await postWithImages(user, ['one', 'two', 'three']);

    const res = await sendEdit(app, user, post.id, {
      content: 'Too many',
      images: [{ file: await testImage() }, { file: await testImage() }],
    });

    expect(res.status).toBe(400);
    expect(errorOf(res).details).toEqual([{ field: 'images', message: 'Attach at most 4 images' }]);
    await expectUnchanged(user, post);
  });

  test('refuses to remove the last image of a post without text', async () => {
    const user = await createUser();
    const post = await postWithImages(user, ['one'], '');

    const res = await editJson(user, post.id, {
      content: '',
      removeImages: [idOf(post, 'one')],
    });

    expect(res.status).toBe(400);
    expect(errorOf(res).details).toEqual([{ field: 'content', message: 'Post cannot be empty' }]);
    await expectUnchanged(user, post);
  });

  test("refuses another post's image, and leaves it alone", async () => {
    const user = await createUser();
    const post = await postWithImages(user, ['mine']);
    const other = await createUser();
    const otherPost = await postWithImages(other, ['theirs']);
    const id = idOf(otherPost, 'theirs');

    const removed = await editJson(user, post.id, { content: 'x', removeImages: [id] });
    const described = await editJson(user, post.id, {
      content: 'x',
      describeImages: [{ id, alt: 'hijacked' }],
    });

    for (const res of [removed, described]) {
      expect(res.status).toBe(400);
      expect(errorOf(res).details).toEqual([{ field: 'images', message: IMAGES_CHANGED }]);
    }
    await expectUnchanged(user, post);
    await expectUnchanged(other, otherPost);
  });

  test.each([
    ['a list that is not one', { removeImages: 'abc' }, 'removeImages'],
    ['an id that is not a UUID', { removeImages: ['abc'] }, 'removeImages[0]'],
    ['an id that is an array', { removeImages: [[faker.string.uuid()]] }, 'removeImages[0]'],
    [
      'more ids than a post has images',
      { removeImages: Array.from({ length: POST_MAX_IMAGES + 1 }, () => faker.string.uuid()) },
      'removeImages',
    ],
    ['a description without an id', { describeImages: [{ alt: 'x' }] }, 'describeImages[0].id'],
    [
      'a description without alt text',
      { describeImages: [{ id: faker.string.uuid() }] },
      'describeImages[0].alt',
    ],
    [
      'a description that is too long',
      {
        describeImages: [
          { id: faker.string.uuid(), alt: 'a'.repeat(POST_IMAGE_ALT_MAX_LENGTH + 1) },
        ],
      },
      'describeImages[0].alt',
    ],
    ['alt text for a new image that was not sent', { alt: ['orphan'] }, 'alt'],
  ])('rejects %s', async (_case, fields, field) => {
    const user = await createUser();
    const post = await createPost(user.id);

    const res = await request(app)
      .patch(`/api/posts/${post.id}`)
      .set(authHeader(user))
      .send({ content: 'x', ...fields });

    expect(res.status).toBe(400);
    expect(errorOf(res).details).toEqual([{ field, message: expect.any(String) as string }]);
  });

  test('names a bad new image by its place after the images kept', async () => {
    const user = await createUser();
    const post = await postWithImages(user, ['one', 'two']);

    const res = await sendEdit(app, user, post.id, {
      content: 'Bad file',
      removeImages: [idOf(post, 'one')],
      images: [{ file: await testImage() }, { file: Buffer.from('not an image') }],
    });

    expect(res.status).toBe(400);
    expect(errorOf(res).details).toEqual([
      { field: 'images', message: 'Image 3 must be a JPEG, PNG or WebP image' },
    ]);
    await expectUnchanged(user, post);
  });

  test("responds 403 for someone else's post and 404 for a deleted one, storing nothing", async () => {
    const [author, other] = await Promise.all([createUser(), createUser()]);
    const post = await postWithImages(author, ['one']);
    const deleted = await createPost(other.id, { deletedAt: new Date() });
    const edit = { content: 'x', images: [{ file: await testImage() }] };

    const [foreign, gone] = await Promise.all([
      sendEdit(app, other, post.id, edit),
      sendEdit(app, other, deleted.id, edit),
    ]);

    expect(foreign.status).toBe(403);
    expect(gone.status).toBe(404);
    expect(await storedFilesOf(other.id)).toEqual([]);
    await expectUnchanged(author, post);
  });

  test('rejects an unverified user', async () => {
    const user = await createUser({ emailVerifiedAt: null });
    const post = await createPost(user.id);

    const res = await sendEdit(app, user, post.id, {
      content: 'x',
      images: [{ file: await testImage() }],
    });

    expect(res.status).toBe(403);
    expect(errorOf(res).code).toBe('EMAIL_NOT_VERIFIED');
  });
});

describe('PATCH /api/posts/:id, failing or racing', () => {
  test('changes nothing when storing a new image fails', async () => {
    const user = await createUser();
    const post = await postWithImages(user, ['one', 'two']);
    let puts = 0;
    setStorage({
      ...originalStorage,
      putObject: async (key, body, contentType) => {
        puts += 1;
        if (puts === 2) throw new Error('bucket unavailable');
        await originalStorage.putObject(key, body, contentType);
      },
    });

    const res = await sendEdit(app, user, post.id, {
      content: 'Edited',
      removeImages: [idOf(post, 'one')],
      images: [{ file: await testImage() }, { file: await testImage() }],
    });

    expect(res.status).toBe(500);
    await expectUnchanged(user, post);
  });

  test('deletes the new files when the post is deleted before the edit is saved', async () => {
    const user = await createUser();
    const post = await createPost(user.id);
    setStorage({
      ...originalStorage,
      putObject: async (key, body, contentType) => {
        await originalStorage.putObject(key, body, contentType);
        await prisma.post.update({ where: { id: post.id }, data: { deletedAt: new Date() } });
      },
    });

    const res = await sendEdit(app, user, post.id, {
      content: 'Too late',
      images: [{ file: await testImage() }],
    });

    expect(res.status).toBe(404);
    expect(await storedFilesOf(user.id)).toEqual([]);
    expect(await prisma.postImage.count()).toBe(0);
  });

  test('concurrent edits cannot pass four images together', async () => {
    const user = await createUser();
    const post = await postWithImages(user, ['one', 'two', 'three']);
    const file = await testImage();
    // Both edits pass the first check, then wait for each other before saving.
    let stored = 0;
    let release = (): void => undefined;
    const bothStored = new Promise<void>((resolve) => (release = resolve));
    setStorage({
      ...originalStorage,
      putObject: async (key, body, contentType) => {
        await originalStorage.putObject(key, body, contentType);
        stored += 1;
        if (stored === 2) release();
        await bothStored;
      },
    });
    const edit = (content: string) => sendEdit(app, user, post.id, { content, images: [{ file }] });

    const responses = await Promise.all([edit('first'), edit('second')]);

    expect(responses.map(({ status }) => status).sort()).toEqual([200, 400]);
    expect(await prisma.postImage.count({ where: { postId: post.id } })).toBe(POST_MAX_IMAGES);
    expect(await storedFilesOf(user.id)).toHaveLength(POST_MAX_IMAGES);
  });
});

describe('PATCH /api/posts/:id rate limit (spec section 10)', () => {
  test('a multipart edit shares the budget for new posts; a JSON edit does not', async () => {
    const user = await createUser();
    const post = await createPost(user.id);
    await exhaust(config.rateLimits.posts.limit, () =>
      request(app).post('/api/posts').set(authHeader(user)).send({}),
    );

    expectRateLimited(await sendEdit(app, user, post.id, { content: 'With a file', images: [] }));
    expect((await editJson(user, post.id, { content: 'Text only' })).status).toBe(200);
  });
});
