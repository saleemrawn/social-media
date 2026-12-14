import { expect } from '@playwright/test';
import type { APIRequestContext, Page } from '@playwright/test';
import type { AuthResponse, RegisterRequest } from '@odin/shared';
import { SEED_PASSWORD } from './env';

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
    password: 'Password123!',
  };
  const response = await request.post('/api/auth/register', { data: input });
  expect(response.status()).toBe(201);
  const { accessToken } = (await response.json()) as AuthResponse;
  return { username, email: input.email, password: input.password, accessToken };
}

/** Fills in and submits the login page, which must be open, without waiting for the outcome. */
export async function logInWith(page: Page, identifier: string, password: string): Promise<void> {
  await page.getByLabel('Email or username').fill(identifier);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Log in' }).click();
}

/** Logs out from the main navigation and waits for the login page. */
export async function logOut(page: Page): Promise<void> {
  await page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('button', { name: 'Log out' })
    .click();
  await expect(page.getByRole('heading', { level: 1, name: 'Log in to Odin' })).toBeVisible();
}

/** Logs a seeded user in through the login page and waits for Home. */
export async function logIn(page: Page, username: string): Promise<void> {
  await page.goto('/login');
  await logInWith(page, username, SEED_PASSWORD);
  await expect(page.getByRole('heading', { level: 1, name: 'Home' })).toBeVisible();
}
