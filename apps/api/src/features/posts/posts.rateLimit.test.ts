import { faker } from '@faker-js/faker';
import request from 'supertest';
import { beforeAll, describe, expect, test } from 'vitest';
import { authHeader } from '../../../test/auth.js';
import { createUser } from '../../../test/factories.js';
import { exhaust, expectRateLimited } from '../../../test/rateLimit.js';
import { createApp } from '../../app.js';
import { config } from '../../core/config.js';

const app = createApp();
const { limit } = config.rateLimits.posts;

function create(user: { id: string }, body: object) {
  return request(app).post('/api/posts').set(authHeader(user)).send(body);
}

beforeAll(() => {
  faker.seed(1066);
});

describe('POST /api/posts rate limit (spec section 10)', () => {
  test('limits creates per user, counting rejected bodies too', async () => {
    const user = await createUser();
    await exhaust(limit, () => create(user, {}));

    expectRateLimited(await create(user, { content: 'one too many' }));
  });

  test('keeps a separate budget for each user', async () => {
    const [user, other] = await Promise.all([createUser(), createUser()]);
    await exhaust(limit + 1, () => create(user, {}));

    expect((await create(other, { content: 'still fine' })).status).toBe(201);
  });

  test('leaves editing to the global limit', async () => {
    const user = await createUser();
    await exhaust(limit + 1, () => create(user, {}));

    const res = await request(app)
      .patch(`/api/posts/${faker.string.uuid()}`)
      .set(authHeader(user))
      .send({ content: 'edit' });

    expect(res.status).toBe(404);
  });
});
