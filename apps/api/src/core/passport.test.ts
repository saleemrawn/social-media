import type { ApiErrorBody } from '@odin/shared';
import express, { type Request } from 'express';
import { Strategy } from 'passport';
import request from 'supertest';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { AppError } from './errors.js';
import { errorHandler } from './middleware/errorHandler.js';
import { authenticate, passport } from './passport.js';

type Outcome =
  { kind: 'success'; user: Express.User } | { kind: 'fail' } | { kind: 'error'; error: unknown };

/** A strategy whose verdict is fixed up front, to exercise the `authenticate()` bridge alone. */
class FixedStrategy extends Strategy {
  constructor(readonly outcome: Outcome) {
    super();
  }

  override authenticate(this: passport.StrategyCreated<this>, _req: Request): void {
    const { outcome } = this;
    if (outcome.kind === 'success') this.success(outcome.user);
    else if (outcome.kind === 'fail') this.fail({ message: 'strategy said no' }, 401);
    else this.error(outcome.error);
  }
}

const SAMPLE_USER = {
  id: 'a1b2c3d4-0000-4000-8000-000000000001',
  username: 'alice',
  displayName: 'Alice',
  avatarPath: null,
  isPrivate: false,
  email: 'alice@example.com',
  emailVerifiedAt: null,
  pendingEmail: null,
} satisfies Express.User;

function appWith(outcome: Outcome) {
  const name = `fixed-${outcome.kind}`;
  passport.use(name, new FixedStrategy(outcome));
  const app = express();
  app.use(passport.initialize());
  app.get('/guarded', authenticate(name, 'Nope, not you'), (req, res) => {
    res.json(req.user);
  });
  app.use(errorHandler);
  return app;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('authenticate', () => {
  test('sets req.user and continues when the strategy succeeds', async () => {
    const res = await request(appWith({ kind: 'success', user: SAMPLE_USER })).get('/guarded');

    expect(res.status).toBe(200);
    expect(res.body).toEqual(SAMPLE_USER);
  });

  test('turns a strategy failure into 401 with the given message and no challenge header', async () => {
    const res = await request(appWith({ kind: 'fail' })).get('/guarded');

    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: { code: 'UNAUTHORIZED', message: 'Nope, not you' } });
    expect(res.headers['www-authenticate']).toBeUndefined();
  });

  test('passes an AppError from the strategy through unchanged', async () => {
    const error = new AppError('ACCOUNT_DEACTIVATED', 'This account is deactivated');

    const res = await request(appWith({ kind: 'error', error })).get('/guarded');

    expect(res.status).toBe(403);
    expect((res.body as ApiErrorBody).error).toEqual({
      code: 'ACCOUNT_DEACTIVATED',
      message: 'This account is deactivated',
    });
  });

  test('hides an unexpected strategy error behind a 500', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const res = await request(appWith({ kind: 'error', error: new Error('db down') })).get(
      '/guarded',
    );

    expect(res.status).toBe(500);
    expect((res.body as ApiErrorBody).error.code).toBe('INTERNAL_ERROR');
  });
});
