import { PAGE_LIMIT_DEFAULT, PAGE_LIMIT_MAX } from '@odin/shared';
import express, { type Request, type Response } from 'express';
import { matchedData } from 'express-validator';
import request from 'supertest';
import { describe, expect, test } from 'vitest';
import { errorHandler } from './middleware/errorHandler.js';
import { validate } from './middleware/validate.js';
import {
  decodeCursor,
  encodeCursor,
  keysetOrderBy,
  keysetWhere,
  pageQuery,
  paginationValidators,
  toPage,
} from './pagination.js';

const ID_A = '0d6f5c1e-0000-4000-8000-00000000000a';
const ID_B = '0d6f5c1e-0000-4000-8000-00000000000b';
const CREATED_AT = new Date('2026-12-01T10:00:00.123Z');

describe('encodeCursor / decodeCursor', () => {
  test('round-trips a position', () => {
    const cursor = encodeCursor({ createdAt: CREATED_AT, id: ID_A });

    expect(decodeCursor(cursor)).toEqual({ createdAt: CREATED_AT, id: ID_A });
  });

  test('produces an opaque URL-safe string', () => {
    expect(encodeCursor({ createdAt: CREATED_AT, id: ID_A })).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  test.each([
    ['not base64 JSON', '!!!'],
    ['JSON that is not an object', Buffer.from('42').toString('base64url')],
    ['a missing id', Buffer.from(JSON.stringify({ createdAt: CREATED_AT })).toString('base64url')],
    [
      'a non-UUID id',
      Buffer.from(JSON.stringify({ createdAt: CREATED_AT, id: 'x' })).toString('base64url'),
    ],
    [
      'an invalid date',
      Buffer.from(JSON.stringify({ createdAt: 'yesterday', id: ID_A })).toString('base64url'),
    ],
  ])('returns null for %s', (_label, cursor) => {
    expect(decodeCursor(cursor)).toBeNull();
  });
});

describe('keysetWhere / keysetOrderBy', () => {
  test('is empty without a cursor', () => {
    expect(keysetWhere(null, 'desc')).toEqual({});
  });

  test('pages strictly before the cursor when newest first', () => {
    expect(keysetWhere({ createdAt: CREATED_AT, id: ID_A }, 'desc')).toEqual({
      OR: [{ createdAt: { lt: CREATED_AT } }, { createdAt: CREATED_AT, id: { lt: ID_A } }],
    });
  });

  test('pages strictly after the cursor when oldest first', () => {
    expect(keysetWhere({ createdAt: CREATED_AT, id: ID_A }, 'asc')).toEqual({
      OR: [{ createdAt: { gt: CREATED_AT } }, { createdAt: CREATED_AT, id: { gt: ID_A } }],
    });
  });

  test('orders by createdAt with id as the tie-break', () => {
    expect(keysetOrderBy('desc')).toEqual([{ createdAt: 'desc' }, { id: 'desc' }]);
  });

  test('breaks ties on another column for tables without an id', () => {
    const cursor = { createdAt: CREATED_AT, id: ID_A };

    expect(keysetWhere(cursor, 'desc', 'followerId')).toEqual({
      OR: [{ createdAt: { lt: CREATED_AT } }, { createdAt: CREATED_AT, followerId: { lt: ID_A } }],
    });
    expect(keysetOrderBy('asc', 'followingId')).toEqual([
      { createdAt: 'asc' },
      { followingId: 'asc' },
    ]);
  });
});

describe('toPage', () => {
  const rows = [
    { id: ID_A, createdAt: CREATED_AT },
    { id: ID_B, createdAt: CREATED_AT },
  ];

  test('returns every row and no cursor when there is no extra row', () => {
    const page = toPage(rows, 2, (row) => row.id);

    expect(page).toEqual({ items: [ID_A, ID_B], nextCursor: null });
  });

  test('drops the probe row and points the cursor at the last item', () => {
    const page = toPage(rows, 1, (row) => row.id);

    expect(page.items).toEqual([ID_A]);
    expect(decodeCursor(page.nextCursor ?? '')).toEqual({ createdAt: CREATED_AT, id: ID_A });
  });
});

describe('paginationValidators + pageQuery', () => {
  function buildApp() {
    const app = express();
    app.get('/items', paginationValidators, validate, (req: Request, res: Response) => {
      res.json(pageQuery(matchedData(req)));
    });
    app.use(errorHandler);
    return app;
  }

  test('defaults to no cursor and the default limit', async () => {
    const res = await request(buildApp()).get('/items');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ cursor: null, limit: PAGE_LIMIT_DEFAULT });
  });

  test('accepts a valid cursor and limit', async () => {
    const cursor = encodeCursor({ createdAt: CREATED_AT, id: ID_A });

    const res = await request(buildApp()).get('/items').query({ cursor, limit: '5' });

    expect(res.body).toEqual({
      cursor: { createdAt: CREATED_AT.toISOString(), id: ID_A },
      limit: 5,
    });
  });

  test.each([
    ['limit', { limit: '0' }],
    ['limit', { limit: String(PAGE_LIMIT_MAX + 1) }],
    ['limit', { limit: 'ten' }],
    ['cursor', { cursor: 'garbage' }],
    ['limit', 'limit=5&limit=6'],
    ['cursor', 'cursor=a&cursor=b'],
  ])('rejects an invalid %s with 400', async (field, query) => {
    const res = await request(buildApp()).get('/items').query(query);

    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({
      error: { code: 'VALIDATION_ERROR', details: [{ field }] },
    });
  });
});
