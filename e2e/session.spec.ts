import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { uniqueUsername } from './accounts';
import { SEED_PASSWORD } from './env';

const homeHeading = (page: Page) => page.getByRole('heading', { level: 1, name: 'Home' });
const loginHeading = (page: Page) =>
  page.getByRole('heading', { level: 1, name: 'Log in to Odin' });

/** The sidebar's Log out at desktop width (the mobile top bar has its own). */
const logOutButton = (page: Page) =>
  page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Log out' });

test('logs in, keeps the session across a reload, and logs out', async ({ page }) => {
  await page.goto('/settings');
  await expect(loginHeading(page)).toBeVisible();

  await page.getByLabel('Email or username').fill('alice');
  await page.getByLabel('Password', { exact: true }).fill(SEED_PASSWORD);
  await page.getByRole('button', { name: 'Log in' }).click();

  // Back to the page first asked for.
  await expect(page).toHaveURL(/\/settings$/);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();

  await logOutButton(page).click();
  await expect(loginHeading(page)).toBeVisible();
  await page.reload();
  await expect(loginHeading(page)).toBeVisible();
});

test('shows wrong credentials inline', async ({ page }) => {
  await page.goto('/login');

  await page.getByLabel('Email or username').fill('alice');
  await page.getByLabel('Password', { exact: true }).fill('not-the-password');
  await page.getByRole('button', { name: 'Log in' }).click();

  await expect(page.getByRole('alert')).toHaveText('Incorrect email/username or password');
});

test('registers a new account and signs it in', async ({ page }) => {
  const username = uniqueUsername();
  await page.goto('/login');
  await page.getByRole('link', { name: 'Create an account' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Create your account' })).toBeVisible();

  await page.getByLabel('Username', { exact: true }).fill(username);
  await page.getByLabel('Display name', { exact: true }).fill('E2E Person');
  await page.getByLabel('Email', { exact: true }).fill(`${username}@example.com`);
  await page.getByLabel('Password', { exact: true }).fill('Password123!');
  await page.getByRole('button', { name: 'Create account' }).click();

  await expect(homeHeading(page)).toBeVisible();
  await expect(page.getByRole('link', { name: 'Profile' })).toHaveAttribute('href', `/${username}`);
});
