import { randomUUID } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import request from 'supertest';
import { describe, expect, test } from 'vitest';
import { createApp } from './app.js';
import { config } from './core/config.js';

describe('createApp', () => {
  test('GET /api/health responds ok', async () => {
    const res = await request(createApp()).get('/api/health');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });

  test('unknown /api routes use the error envelope', async () => {
    const res = await request(createApp()).get('/api/does-not-exist');

    expect(res.status).toBe(404);
    expect(res.body).toMatchObject({ error: { code: 'NOT_FOUND' } });
  });

  test('does not advertise Express', async () => {
    const res = await request(createApp()).get('/api/health');

    expect(res.headers['x-powered-by']).toBeUndefined();
  });
});

describe('security headers', () => {
  test('API responses carry the helmet headers', async () => {
    const res = await request(createApp()).get('/api/health');

    expect(res.headers).toMatchObject({
      'content-security-policy': expect.stringContaining("default-src 'self'") as string,
      'cross-origin-resource-policy': 'same-origin',
      'referrer-policy': 'no-referrer',
      'strict-transport-security': expect.stringContaining('max-age=') as string,
      'x-content-type-options': 'nosniff',
      'x-frame-options': 'SAMEORIGIN',
    });
  });

  test('API responses are never cached, errors included', async () => {
    const app = createApp();

    const ok = await request(app).get('/api/health');
    const notFound = await request(app).get('/api/does-not-exist');

    expect(ok.headers['cache-control']).toBe('no-store');
    expect(notFound.headers['cache-control']).toBe('no-store');
  });

  test('avatars carry the helmet headers and keep their long-lived cache header', async () => {
    const dir = join(config.uploadDir, 'avatars');
    const file = `${randomUUID()}.webp`;
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, file), 'not really an image');
    try {
      const res = await request(createApp()).get(`/uploads/avatars/${file}`);

      expect(res.status).toBe(200);
      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(res.headers['cross-origin-resource-policy']).toBe('same-origin');
      expect(res.headers['cache-control']).toContain('immutable');
    } finally {
      await unlink(join(dir, file));
    }
  });
});
