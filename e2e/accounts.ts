import { expect } from '@playwright/test';
import type { APIRequestContext } from '@playwright/test';
import type { AuthResponse, RegisterRequest } from '@odin/shared';

export interface Account {
  username: string;
  email: string;
  password: string;
  accessToken: string;
}

/** A username no earlier run has taken: the E2E database is only reseeded per run. */
export function uniqueUsername(): string {
  return `e2e_${Date.now().toString(36)}${Math.floor(Math.random() * 36 ** 2).toString(36)}`;
}

/**
 * Registers a fresh account through the API. Flows that change a password use one, so the
 * seeded users stay as other specs expect them. Registration is limited to 5 an hour per IP
 * (spec section 10), so keep the number of these per run small.
 */
export async function registerAccount(request: APIRequestContext): Promise<Account> {
  const username = uniqueUsername();
  const input: RegisterRequest = {
    username,
    displayName: 'E2E Person',
    email: `${username}@example.com`,
    password: 'password123',
  };
  const response = await request.post('/api/auth/register', { data: input });
  expect(response.status()).toBe(201);
  const { accessToken } = (await response.json()) as AuthResponse;
  return { username, email: input.email, password: input.password, accessToken };
}
