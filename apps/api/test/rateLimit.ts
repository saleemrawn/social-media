import type { ApiErrorBody } from '@odin/shared';
import type { Response } from 'supertest';
import { expect } from 'vitest';

/** Sends `count` requests one after another (so the limiter counts them in order); returns the last. */
export async function exhaust(
  count: number,
  send: (index: number) => PromiseLike<Response>,
): Promise<Response | undefined> {
  let last: Response | undefined;
  for (let index = 0; index < count; index += 1) {
    last = await send(index);
  }
  return last;
}

/** Asserts the `429 RATE_LIMITED` envelope with a `Retry-After` in whole seconds (spec section 10). */
export function expectRateLimited(res: Response): void {
  expect(res.status).toBe(429);
  expect((res.body as ApiErrorBody).error.code).toBe('RATE_LIMITED');
  expect(res.headers['retry-after']).toMatch(/^[1-9]\d*$/);
}
