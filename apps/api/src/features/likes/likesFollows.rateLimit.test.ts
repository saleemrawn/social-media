import { faker } from '@faker-js/faker';
import request from 'supertest';
import { beforeAll, describe, expect, test } from 'vitest';
import { authHeader } from '../../../test/auth.js';
import { createUser } from '../../../test/factories.js';
import { exhaust, expectRateLimited } from '../../../test/rateLimit.js';
import { createApp } from '../../app.js';
import { config } from '../../core/config.js';

const app = createApp();
const { limit } = config.rateLimits.likesFollows;

/** Like, unlike, follow and unfollow in turn, on targets that don't exist (404s still count). */
function action(user: { id: string }, index: number) {
  const as = authHeader(user);
  const post = `/api/posts/${faker.string.uuid()}/like`;
  const follow = `/api/users/nobody_${index}/follow`;
  switch (index % 4) {
    case 0:
      return request(app).post(post).set(as);
    case 1:
      return request(app).delete(post).set(as);
    case 2:
      return request(app).post(follow).set(as);
    default:
      return request(app).delete(follow).set(as);
  }
}

beforeAll(() => {
  faker.seed(1415);
});

describe('likes and follows rate limit (spec section 10)', () => {
  test.each([0, 1, 2, 3])(
    'shares one budget across like, unlike, follow and unfollow (then action %i)',
    async (next) => {
      const user = await createUser();
      await exhaust(limit, (index) => action(user, index));

      expectRateLimited(await action(user, next));
    },
  );

  test('keeps a separate budget for each user', async () => {
    const [user, other] = await Promise.all([createUser(), createUser()]);
    await exhaust(limit + 1, (index) => action(user, index));

    expect((await action(other, 0)).status).toBe(404);
  });
});
