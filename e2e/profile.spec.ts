import { expect, test } from '@playwright/test';
import type { Locator } from '@playwright/test';
import { SEED_PASSWORD } from './env';

async function countIn(link: Locator): Promise<number> {
  return Number.parseInt((await link.textContent()) ?? '', 10);
}

// The seed never makes its fixed accounts follow each other, so carol starts out not following
// alice. The test unfollows at the end, leaving that state for later flows (e.g. flow 2).
test('follows an account from its profile, sees it in the follower list, and unfollows', async ({
  page,
}) => {
  await page.goto('/login');
  await page.getByLabel('Email or username').fill('carol');
  await page.getByLabel('Password', { exact: true }).fill(SEED_PASSWORD);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Home' })).toBeVisible();

  await page.goto('/alice');
  const followers = page.getByRole('link', { name: /^\d+ Followers?$/ });
  await expect(followers).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Posts' })).toHaveAttribute('aria-selected', 'true');
  const before = await countIn(followers);

  await page.getByRole('button', { name: 'Follow', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Following' })).toBeVisible();
  await expect(followers).toHaveText(new RegExp(`^${before + 1} Followers?$`));

  // The follow comes back from the API, not just from local state.
  await page.reload();
  await expect(page.getByRole('button', { name: 'Following' })).toBeVisible();

  await followers.click();
  await expect(page).toHaveURL(/\/alice\/followers$/);
  const list = page.getByRole('region', { name: 'Followers' });
  await expect(list.getByRole('link', { name: /@carol/ })).toBeVisible();

  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('button', { name: 'Following' }).click();
  await expect(page.getByRole('button', { name: 'Follow', exact: true })).toBeVisible();
  await expect(followers).toHaveText(new RegExp(`^${before} Followers?$`));

  await page.reload();
  await expect(page.getByRole('button', { name: 'Follow', exact: true })).toBeVisible();
});
