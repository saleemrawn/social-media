import { faker } from '@faker-js/faker';
import { AVATAR_MAX_BYTES, type ApiErrorBody, type CurrentUser } from '@odin/shared';
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp, { type FormatEnum } from 'sharp';
import type { Response } from 'supertest';
import request from 'supertest';
import { beforeAll, describe, expect, test } from 'vitest';
import { authHeader } from '../../../test/auth.js';
import { createUser } from '../../../test/factories.js';
import { exhaust, expectRateLimited } from '../../../test/rateLimit.js';
import { createApp } from '../../app.js';
import { config } from '../../core/config.js';
import { prisma } from '../../core/db.js';

const app = createApp();
const AVATAR_SIZE_PX = 400;
const UPLOADS_URL_PREFIX = '/uploads/';

function errorOf(res: Response): ApiErrorBody['error'] {
  return (res.body as ApiErrorBody).error;
}

function userOf(res: Response): CurrentUser {
  return res.body as CurrentUser;
}

/** A solid-colour test image; JPEGs carry EXIF so stripping can be checked. */
function image(format: keyof FormatEnum, width = 800, height = 600): Promise<Buffer> {
  const pipeline = sharp({
    create: { width, height, channels: 3, background: { r: 51, g: 102, b: 204 } },
  });
  const withExif =
    format === 'jpeg' ? pipeline.withExif({ IFD0: { Copyright: 'secret' } }) : pipeline;
  return withExif.toFormat(format).toBuffer();
}

function upload(user: { id: string }, file: Buffer, filename = 'avatar.jpg', field = 'avatar') {
  return request(app).put('/api/me/avatar').set(authHeader(user)).attach(field, file, filename);
}

function halve(file: Buffer): Buffer {
  return file.subarray(0, Math.floor(file.length / 2));
}

/** Where an `avatarUrl` lives on disk under UPLOAD_DIR. */
function diskPathOf(avatarUrl: string): string {
  return join(config.uploadDir, avatarUrl.slice(UPLOADS_URL_PREFIX.length));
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

beforeAll(() => {
  faker.seed(3007);
});

describe('authentication', () => {
  test.each(['put', 'delete'] as const)(
    '%s /api/me/avatar responds 401 without a token',
    async (method) => {
      const res = await request(app)[method]('/api/me/avatar');

      expect(res.status).toBe(401);
      expect(errorOf(res).code).toBe('UNAUTHORIZED');
    },
  );
});

describe('PUT /api/me/avatar', () => {
  test.each(['jpeg', 'png', 'webp'] as const)(
    'accepts a %s and returns the current user',
    async (format) => {
      const user = await createUser();

      const res = await upload(user, await image(format), `avatar.${format}`);

      expect(res.status).toBe(200);
      expect(userOf(res)).toMatchObject({ id: user.id, email: user.email, emailVerified: true });
      expect(userOf(res).avatarUrl).toMatch(
        new RegExp(`^/uploads/avatars/${user.id}-[0-9a-f]+\\.webp$`),
      );
      const stored = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
      expect(`${UPLOADS_URL_PREFIX}${stored.avatarPath ?? ''}`).toBe(userOf(res).avatarUrl);
    },
  );

  test('serves a 400×400 WebP without metadata, with no auth', async () => {
    const user = await createUser();
    const uploaded = await upload(user, await image('jpeg', 1200, 500));

    const res = await download(userOf(uploaded).avatarUrl ?? '');

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('image/webp');
    const metadata = await sharp(res.body as Buffer).metadata();
    expect(metadata).toMatchObject({
      format: 'webp',
      width: AVATAR_SIZE_PX,
      height: AVATAR_SIZE_PX,
    });
    expect(metadata.exif).toBeUndefined();
  });

  test('deletes the previous file when replaced', async () => {
    const user = await createUser();
    const first = await upload(user, await image('png'), 'first.png');

    const second = await upload(user, await image('jpeg'));

    expect(second.status).toBe(200);
    expect(userOf(second).avatarUrl).not.toBe(userOf(first).avatarUrl);
    expect(existsSync(diskPathOf(userOf(first).avatarUrl ?? ''))).toBe(false);
    expect(existsSync(diskPathOf(userOf(second).avatarUrl ?? ''))).toBe(true);
  });

  test.each([
    ['a GIF', () => image('gif'), 'avatar.gif'],
    ['a text file named .png', () => Promise.resolve(Buffer.from('not an image')), 'avatar.png'],
    ['a JPEG header alone', async () => (await image('jpeg')).subarray(0, 64), 'avatar.jpg'],
    ['a JPEG cut off mid-image', async () => halve(await image('jpeg')), 'avatar.jpg'],
    [
      'a file over the size limit',
      () => Promise.resolve(Buffer.alloc(AVATAR_MAX_BYTES + 1)),
      'a.jpg',
    ],
  ])('rejects %s with 400 VALIDATION_ERROR', async (_case, makeFile, filename) => {
    const user = await createUser({ avatarPath: 'avatars/existing.webp' });

    const res = await upload(user, await makeFile(), filename);

    expect(res.status).toBe(400);
    expect(errorOf(res)).toMatchObject({
      code: 'VALIDATION_ERROR',
      details: [{ field: 'avatar' }],
    });
    const stored = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(stored.avatarPath).toBe('avatars/existing.webp');
  });

  test('rejects a file in another field', async () => {
    const user = await createUser();

    const res = await upload(user, await image('png'), 'avatar.png', 'photo');

    expect(res.status).toBe(400);
    expect(errorOf(res).code).toBe('VALIDATION_ERROR');
  });

  test('rejects a malformed multipart body', async () => {
    const user = await createUser();

    const res = await request(app)
      .put('/api/me/avatar')
      .set(authHeader(user))
      .set('Content-Type', 'multipart/form-data; boundary=odin')
      .send('--odin\r\nContent-Disposition: form-data; name="avatar"; filename="a.png"\r\n\r\nabc');

    expect(res.status).toBe(400);
    expect(errorOf(res)).toMatchObject({
      code: 'VALIDATION_ERROR',
      details: [{ field: 'avatar' }],
    });
  });

  test('rejects a request without a file', async () => {
    const user = await createUser();

    const res = await request(app).put('/api/me/avatar').set(authHeader(user));

    expect(res.status).toBe(400);
    expect(errorOf(res)).toMatchObject({
      code: 'VALIDATION_ERROR',
      details: [{ field: 'avatar', message: 'Choose an image to upload' }],
    });
  });

  test('rejects text fields, so the body stays bounded by the file limit', async () => {
    const user = await createUser();

    const res = await request(app)
      .put('/api/me/avatar')
      .set(authHeader(user))
      .field('note', 'x'.repeat(1024))
      .attach('avatar', await image('png'), 'avatar.png');

    expect(res.status).toBe(400);
    expect(errorOf(res)).toMatchObject({
      code: 'VALIDATION_ERROR',
      details: [{ field: 'avatar' }],
    });
    const stored = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(stored.avatarPath).toBeNull();
  });
});

describe('DELETE /api/me/avatar', () => {
  test('clears the avatar and deletes its file', async () => {
    const user = await createUser();
    const uploaded = await upload(user, await image('png'), 'avatar.png');
    const avatarUrl = userOf(uploaded).avatarUrl ?? '';

    const res = await request(app).delete('/api/me/avatar').set(authHeader(user));

    expect(res.status).toBe(204);
    expect(existsSync(diskPathOf(avatarUrl))).toBe(false);
    const stored = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(stored.avatarPath).toBeNull();
  });

  test('succeeds when there is no avatar or its file is already gone', async () => {
    const [none, missing] = await Promise.all([
      createUser(),
      createUser({ avatarPath: 'avatars/missing.webp' }),
    ]);

    const first = await request(app).delete('/api/me/avatar').set(authHeader(none));
    const second = await request(app).delete('/api/me/avatar').set(authHeader(missing));

    expect(first.status).toBe(204);
    expect(second.status).toBe(204);
  });

  test.each(['keep.txt', 'avatars/../keep.txt'])(
    'never deletes a file outside the avatars folder (%s)',
    async (avatarPath) => {
      const keep = join(config.uploadDir, 'keep.txt');
      await mkdir(config.uploadDir, { recursive: true });
      await writeFile(keep, 'keep me');
      const user = await createUser({ avatarPath });

      const res = await request(app).delete('/api/me/avatar').set(authHeader(user));

      expect(res.status).toBe(204);
      expect(existsSync(keep)).toBe(true);
    },
  );
});

describe('GET /uploads/avatars/:file', () => {
  test('responds 404 for an unknown file', async () => {
    const res = await request(app).get('/uploads/avatars/unknown.webp');

    expect(res.status).toBe(404);
  });
});

describe('PUT /api/me/avatar rate limit (spec section 10)', () => {
  const send = (user: { id: string }) => request(app).put('/api/me/avatar').set(authHeader(user));

  test('limits uploads per user, counting rejected ones too', async () => {
    const [user, other] = await Promise.all([createUser(), createUser()]);
    await exhaust(config.rateLimits.avatar.limit, () => send(user));

    expectRateLimited(await send(user));
    expect((await send(other)).status).toBe(400);
  });
});
