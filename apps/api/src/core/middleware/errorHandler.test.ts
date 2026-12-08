import express from 'express';
import request from 'supertest';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { AppError } from '../errors.js';
import { errorHandler, notFoundHandler } from './errorHandler.js';

function appThatThrows(error: unknown) {
  const app = express();
  app.use(express.json());
  app.get('/boom', () => {
    throw error;
  });
  app.post('/echo', (req, res) => {
    res.json(req.body);
  });
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('errorHandler', () => {
  test('renders an AppError with its status and envelope', async () => {
    const res = await request(appThatThrows(new AppError('CONFLICT', 'Taken'))).get('/boom');

    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: { code: 'CONFLICT', message: 'Taken' } });
  });

  test('hides unexpected errors behind a generic 500 and logs them', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const res = await request(appThatThrows(new Error('db password is hunter2'))).get('/boom');

    expect(res.status).toBe(500);
    expect(res.body).toEqual({
      error: { code: 'INTERNAL_ERROR', message: 'Something went wrong' },
    });
    expect(JSON.stringify(res.body)).not.toContain('hunter2');
    expect(log).toHaveBeenCalledOnce();
  });

  test('turns malformed JSON into a 400 VALIDATION_ERROR', async () => {
    const res = await request(appThatThrows(null))
      .post('/echo')
      .set('Content-Type', 'application/json')
      .send('{"oops":');

    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ error: { code: 'VALIDATION_ERROR' } });
  });
});

describe('errorHandler after the response has started', () => {
  test('defers to Express, which aborts the connection instead of sending a second body', async () => {
    const app = express();
    app.get('/partial', (_req, res, next) => {
      res.status(200).write('partial');
      next(new AppError('CONFLICT', 'too late'));
    });
    app.use(errorHandler);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    await expect(request(app).get('/partial')).rejects.toThrow(/aborted|socket hang up/);
  });
});

describe('notFoundHandler', () => {
  test('responds 404 NOT_FOUND for unmatched routes', async () => {
    const res = await request(appThatThrows(null)).get('/nope');

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: { code: 'NOT_FOUND', message: 'Route not found' } });
  });
});
