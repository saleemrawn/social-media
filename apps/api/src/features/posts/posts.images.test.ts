import { faker } from '@faker-js/faker';
import {
  POST_IMAGE_ALT_MAX_LENGTH,
  POST_IMAGE_MAX_BYTES,
  POST_MAX_IMAGES,
  type ApiErrorBody,
  type NotificationDTO,
  type Paginated,
  type PostDTO,
  type ThreadResponse,
} from '@odin/shared';
import { existsSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import sharp, { type FormatEnum } from 'sharp';
import type { Response } from 'supertest';
import request from 'supertest';
import { afterEach, beforeAll, describe, expect, test } from 'vitest';
import { authHeader } from '../../../test/auth.js';
import { createPost, createUser } from '../../../test/factories.js';
import { exhaust, expectRateLimited } from '../../../test/rateLimit.js';
import { createApp } from '../../app.js';
import { config } from '../../core/config.js';
import { prisma } from '../../core/db.js';
import { getStorage, setStorage } from '../../core/storage/index.js';

const app = createApp();
const POSTS_DIR = join(config.uploadDir, 'posts');
const MAX_SIDE_PX = 2048;
const originalStorage = getStorage();

interface Upload {
  file: Buffer;
  name?: string;
}

interface MultipartPost {
  content?: string;
  parentId?: string;
  images?: readonly Upload[];
  alt?: readonly string[];
  /** Files in a field other than `images`. */
  field?: string;
}

function postOf(res: Response): PostDTO {
  return res.body as PostDTO;
}

function errorOf(res: Response): ApiErrorBody['error'] {
  return (res.body as ApiErrorBody).error;
}

/** A solid-colour test image; JPEGs carry EXIF so stripping can be checked. */
function image(format: keyof FormatEnum = 'png', width = 300, height = 200): Promise<Buffer> {
  const pipeline = sharp({
    create: { width, height, channels: 3, background: { r: 204, g: 102, b: 51 } },
  });
  const withExif =
    format === 'jpeg' ? pipeline.withExif({ IFD0: { Copyright: 'secret' } }) : pipeline;
  return withExif.toFormat(format).toBuffer();
}

/** POST /api/posts as multipart, the way the web composer sends images. */
function send(user: { id: string }, post: MultipartPost) {
  let req = request(app).post('/api/posts').set(authHeader(user));
  if (post.content !== undefined) req = req.field('content', post.content);
  if (post.parentId !== undefined) req = req.field('parentId', post.parentId);
  (post.alt ?? []).forEach((alt, index) => {
    req = req.field(`alt[${index}]`, alt);
  });
  (post.images ?? []).forEach(({ file, name }, index) => {
    req = req.attach(post.field ?? 'images', file, name ?? `image-${index}.png`);
  });
  return req;
}

/** Fetches a static file as raw bytes, whatever its content type. */
function download(url: string) {
  return request(app)
    .get(url)
    .buffer(true)
    .parse((res, done) => {
      const chunks: Buffer[] = [];
      res.on('data', (chunk: Buffer) => chunks.push(chunk));
      res.on('end', () => done(null, Buffer.concat(chunks)));
    });
}

/** Where a local `/uploads/…` URL lives on disk. */
function diskPathOf(url: string): string {
  return join(config.uploadDir, url.slice('/uploads/'.length));
}

/** The post image files stored for a user, whatever post they belong to. */
async function storedFilesOf(userId: string): Promise<string[]> {
  if (!existsSync(POSTS_DIR)) return [];
  return (await readdir(POSTS_DIR)).filter((file) => file.startsWith(userId));
}

beforeAll(() => {
  faker.seed(3019);
});

afterEach(() => {
  setStorage(originalStorage);
});

describe('POST /api/posts with images', () => {
  test('creates a post with an image and returns it in the PostDTO', async () => {
    const user = await createUser();

    const res = await send(user, { content: 'Look', images: [{ file: await image() }] });

    expect(res.status).toBe(201);
    expect(postOf(res)).toMatchObject({ content: 'Look', parentId: null });
    expect(postOf(res).images).toEqual([
      {
        url: expect.stringMatching(
          new RegExp(`^/uploads/posts/${user.id}-[0-9a-f]{16}\\.webp$`),
        ) as string,
        width: 300,
        height: 200,
        alt: '',
      },
    ]);
  });

  test('keeps up to four images in the order sent, with their trimmed alt text', async () => {
    const user = await createUser();
    const widths = [400, 100, 300, 200];
    const images = await Promise.all(
      widths.map(async (width) => ({ file: await image('png', width, 100) })),
    );

    const res = await send(user, {
      content: 'Four',
      images,
      alt: ['  first  ', '', 'third', 'fourth'],
    });

    expect(res.status).toBe(201);
    expect(postOf(res).images.map(({ width, alt }) => ({ width, alt }))).toEqual([
      { width: 400, alt: 'first' },
      { width: 100, alt: '' },
      { width: 300, alt: 'third' },
      { width: 200, alt: 'fourth' },
    ]);
    const rows = await prisma.postImage.findMany({ orderBy: { position: 'asc' } });
    expect(rows.map((row) => row.position)).toEqual([0, 1, 2, 3]);
  });

  test('accepts a post with images and no text', async () => {
    const user = await createUser();

    const res = await send(user, { content: '   ', images: [{ file: await image() }] });

    expect(res.status).toBe(201);
    expect(postOf(res).content).toBe('');
    expect(postOf(res).images).toHaveLength(1);
  });

  test('accepts a post with images and no content field at all', async () => {
    const user = await createUser();

    const res = await send(user, { images: [{ file: await image() }] });

    expect(res.status).toBe(201);
    expect(postOf(res).content).toBe('');
  });

  test('fits a large image inside 2048×2048 and never enlarges a small one', async () => {
    const user = await createUser();

    const res = await send(user, {
      content: 'Sizes',
      images: [{ file: await image('png', 3000, 1500) }, { file: await image('png', 120, 80) }],
    });

    expect(res.status).toBe(201);
    expect(postOf(res).images.map(({ width, height }) => ({ width, height }))).toEqual([
      { width: MAX_SIDE_PX, height: MAX_SIDE_PX / 2 },
      { width: 120, height: 80 },
    ]);
  });

  test('serves the stored image as a WebP without metadata, with no auth and a long cache', async () => {
    const user = await createUser();
    const created = await send(user, {
      content: 'Photo',
      images: [{ file: await image('jpeg', 640, 480), name: 'photo.jpg' }],
    });

    const res = await download(postOf(created).images[0]?.url ?? '');

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('image/webp');
    expect(res.headers['cache-control']).toContain('immutable');
    const metadata = await sharp(res.body as Buffer).metadata();
    expect(metadata).toMatchObject({ format: 'webp', width: 640, height: 480 });
    expect(metadata.exif).toBeUndefined();
  });

  test('attaches images to a reply', async () => {
    const [author, replier] = await Promise.all([createUser(), createUser()]);
    const parent = await createPost(author.id);

    const res = await send(replier, { parentId: parent.id, images: [{ file: await image() }] });

    expect(res.status).toBe(201);
    expect(postOf(res).parentId).toBe(parent.id);
    expect(postOf(res).images).toHaveLength(1);
  });

  test('shows the images wherever the post appears: feed, thread and notifications', async () => {
    const [author, replier] = await Promise.all([createUser(), createUser()]);
    const created = await send(author, { content: 'Mine', images: [{ file: await image() }] });
    const post = postOf(created);
    const reply = postOf(
      await send(replier, { parentId: post.id, images: [{ file: await image() }], alt: ['A'] }),
    );

    const [feed, thread, notifications] = await Promise.all([
      request(app).get('/api/feed').set(authHeader(author)),
      request(app).get(`/api/posts/${post.id}`).set(authHeader(author)),
      request(app).get('/api/notifications').set(authHeader(author)),
    ]);

    expect((feed.body as Paginated<PostDTO>).items[0]?.images).toEqual(post.images);
    expect((thread.body as ThreadResponse).post.images).toEqual(post.images);
    const [notification] = (notifications.body as Paginated<NotificationDTO>).items;
    expect(notification).toMatchObject({ type: 'REPLY', post: { images: reply.images } });
  });

  test('still takes a JSON post, with no images', async () => {
    const user = await createUser();

    const res = await request(app)
      .post('/api/posts')
      .set(authHeader(user))
      .send({ content: 'Plain' });

    expect(res.status).toBe(201);
    expect(postOf(res).images).toEqual([]);
  });
});

describe('POST /api/posts image validation', () => {
  /** Every refused post leaves no post, no image rows and no files. */
  async function expectNothingStored(userId: string): Promise<void> {
    expect(await prisma.post.count()).toBe(0);
    expect(await prisma.postImage.count()).toBe(0);
    expect(await storedFilesOf(userId)).toEqual([]);
  }

  test('rejects more than four images', async () => {
    const user = await createUser();
    const file = await image();

    const res = await send(user, {
      content: 'Too many',
      images: Array.from({ length: POST_MAX_IMAGES + 1 }, () => ({ file })),
    });

    expect(res.status).toBe(400);
    expect(errorOf(res)).toMatchObject({
      code: 'VALIDATION_ERROR',
      details: [{ field: 'images' }],
    });
    await expectNothingStored(user.id);
  });

  test('rejects an image over the size limit', async () => {
    const user = await createUser();

    const res = await send(user, {
      content: 'Big',
      images: [{ file: Buffer.alloc(POST_IMAGE_MAX_BYTES + 1) }],
    });

    expect(res.status).toBe(400);
    expect(errorOf(res).details).toEqual([
      { field: 'images', message: 'Each image must be at most 5 MB' },
    ]);
    await expectNothingStored(user.id);
  });

  test('names the image of another type, and stores none of the others', async () => {
    const user = await createUser();

    const res = await send(user, {
      content: 'Mixed',
      images: [{ file: await image() }, { file: Buffer.from('not an image'), name: 'fake.png' }],
    });

    expect(res.status).toBe(400);
    expect(errorOf(res).details).toEqual([
      { field: 'images', message: 'Image 2 must be a JPEG, PNG or WebP image' },
    ]);
    await expectNothingStored(user.id);
  });

  test('rejects a GIF', async () => {
    const user = await createUser();

    const res = await send(user, { content: 'Gif', images: [{ file: await image('gif') }] });

    expect(res.status).toBe(400);
    expect(errorOf(res).details).toEqual([
      { field: 'images', message: 'Image 1 must be a JPEG, PNG or WebP image' },
    ]);
  });

  test('rejects an image that cannot be decoded', async () => {
    const user = await createUser();
    const jpeg = await image('jpeg', 1600, 1200);

    const res = await send(user, {
      content: 'Cut',
      images: [{ file: jpeg.subarray(0, Math.floor(jpeg.length / 2)), name: 'cut.jpg' }],
    });

    expect(res.status).toBe(400);
    expect(errorOf(res).details).toEqual([
      { field: 'images', message: 'Image 1 could not be read' },
    ]);
    await expectNothingStored(user.id);
  });

  test('rejects images in another field', async () => {
    const user = await createUser();

    const res = await send(user, {
      content: 'Elsewhere',
      images: [{ file: await image() }],
      field: 'photos',
    });

    expect(res.status).toBe(400);
    expect(errorOf(res).details).toMatchObject([{ field: 'images' }]);
  });

  test('rejects more descriptions than images', async () => {
    const user = await createUser();

    const res = await send(user, {
      content: 'Alts',
      images: [{ file: await image() }],
      alt: ['one', 'two'],
    });

    expect(res.status).toBe(400);
    expect(errorOf(res).details).toMatchObject([{ field: 'alt' }]);
    await expectNothingStored(user.id);
  });

  test('rejects a description over the limit', async () => {
    const user = await createUser();

    const res = await send(user, {
      content: 'Long alt',
      images: [{ file: await image() }],
      alt: ['a'.repeat(POST_IMAGE_ALT_MAX_LENGTH + 1)],
    });

    expect(res.status).toBe(400);
    expect(errorOf(res).details).toEqual([
      { field: 'alt[0]', message: 'Description must be at most 1000 characters' },
    ]);
  });

  test('rejects a description sent without any image', async () => {
    const user = await createUser();

    const res = await request(app)
      .post('/api/posts')
      .set(authHeader(user))
      .send({ content: 'No image', alt: ['orphan'] });

    expect(res.status).toBe(400);
    expect(errorOf(res).details).toMatchObject([{ field: 'alt' }]);
  });

  test('still rejects an empty post without images', async () => {
    const user = await createUser();

    const res = await send(user, { content: '  ' });

    expect(res.status).toBe(400);
    expect(errorOf(res).details).toEqual([{ field: 'content', message: 'Post cannot be empty' }]);
  });

  test('rejects an unverified user before reading the images', async () => {
    const user = await createUser({ emailVerifiedAt: null });

    const res = await send(user, { content: 'Hi', images: [{ file: await image() }] });

    expect(res.status).toBe(403);
    expect(errorOf(res).code).toBe('EMAIL_NOT_VERIFIED');
    await expectNothingStored(user.id);
  });

  test('applies the posts rate limit before reading the upload', async () => {
    const user = await createUser();
    await exhaust(config.rateLimits.posts.limit, () =>
      request(app).post('/api/posts').set(authHeader(user)).send({}),
    );

    const res = await request(app)
      .post('/api/posts')
      .set(authHeader(user))
      .set('Content-Type', 'multipart/form-data; boundary=odin')
      .send('--odin\r\nContent-Disposition: form-data; name="images"; filename="a.png"\r\n\r\nabc');

    expectRateLimited(res);
  });

  test('deletes the images already stored when storing another one fails', async () => {
    const user = await createUser();
    let puts = 0;
    setStorage({
      ...originalStorage,
      putObject: async (key, body, contentType) => {
        puts += 1;
        if (puts === 2) throw new Error('bucket unavailable');
        await originalStorage.putObject(key, body, contentType);
      },
    });

    const res = await send(user, {
      content: 'Two',
      images: [{ file: await image() }, { file: await image() }],
    });

    expect(res.status).toBe(500);
    await expectNothingStored(user.id);
  });

  test('deletes the stored images when the post cannot be saved', async () => {
    const user = await createUser();
    const parent = await createPost(user.id);
    // The parent passes the reply check, then disappears before the post is saved.
    setStorage({
      ...originalStorage,
      putObject: async (key, body, contentType) => {
        await originalStorage.putObject(key, body, contentType);
        await prisma.post.delete({ where: { id: parent.id } });
      },
    });

    const res = await send(user, { parentId: parent.id, images: [{ file: await image() }] });

    expect(res.status).toBe(500);
    await expectNothingStored(user.id);
  });
});

describe('editing and deleting a post with images', () => {
  async function postWithImages(user: { id: string }): Promise<PostDTO> {
    return postOf(
      await send(user, {
        content: 'Pictures',
        images: [{ file: await image() }, { file: await image() }],
      }),
    );
  }

  test('an edit changes the text and keeps the images', async () => {
    const user = await createUser();
    const post = await postWithImages(user);

    const res = await request(app)
      .patch(`/api/posts/${post.id}`)
      .set(authHeader(user))
      .send({ content: 'Edited' });

    expect(res.status).toBe(200);
    expect(postOf(res)).toMatchObject({ content: 'Edited', images: post.images });
  });

  test('an edit may empty the text of a post with images', async () => {
    const user = await createUser();
    const post = await postWithImages(user);

    const res = await request(app)
      .patch(`/api/posts/${post.id}`)
      .set(authHeader(user))
      .send({ content: '   ' });

    expect(res.status).toBe(200);
    expect(postOf(res).content).toBe('');
  });

  test('deleting the post deletes its image rows and files', async () => {
    const user = await createUser();
    const post = await postWithImages(user);

    const res = await request(app).delete(`/api/posts/${post.id}`).set(authHeader(user));

    expect(res.status).toBe(204);
    expect(await prisma.postImage.count()).toBe(0);
    for (const { url } of post.images) expect(existsSync(diskPathOf(url))).toBe(false);
  });

  test('a deleted post with replies is a tombstone without images', async () => {
    const [author, replier] = await Promise.all([createUser(), createUser()]);
    const post = await postWithImages(author);
    const reply = postOf(await send(replier, { parentId: post.id, content: 'Nice' }));
    await request(app).delete(`/api/posts/${post.id}`).set(authHeader(author));

    const res = await request(app).get(`/api/posts/${reply.id}`).set(authHeader(replier));

    expect((res.body as ThreadResponse).ancestors[0]).toMatchObject({
      deleted: true,
      content: '',
      images: [],
    });
  });

  test('the post still deletes when its files cannot be', async () => {
    const user = await createUser();
    const post = await postWithImages(user);
    setStorage({
      ...originalStorage,
      deleteObject: () => Promise.reject(new Error('bucket unavailable')),
    });

    const res = await request(app).delete(`/api/posts/${post.id}`).set(authHeader(user));

    expect(res.status).toBe(204);
    expect(await prisma.postImage.count()).toBe(0);
  });
});
