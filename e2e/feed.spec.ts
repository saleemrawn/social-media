import { expect, test } from '@playwright/test';
import { uniqueUsername } from './accounts';
import { latestLinkTo } from './mailpit';

test('flow 1: a new account verifies its email, then posts and sees the post in its feed', async ({
  page,
  request,
}) => {
  const username = uniqueUsername();
  const email = `${username}@example.com`;
  const content = `Hello from ${username}`;

  await page.goto('/register');
  await page.getByLabel('Username', { exact: true }).fill(username);
  await page.getByLabel('Display name', { exact: true }).fill('E2E Person');
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill('Password123!');
  await page.getByRole('button', { name: 'Create account' }).click();

  // Unverified: the banner shows and the composer is disabled (spec 5.10).
  const banner = page.getByRole('region', { name: 'Email verification' });
  const composer = page.getByRole('textbox', { name: "What's happening?" });
  await expect(page.getByRole('heading', { level: 1, name: 'Home' })).toBeVisible();
  await expect(banner).toContainText(`Verify ${email} to post and interact.`);
  await expect(composer).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Post', exact: true })).toBeDisabled();

  const link = await latestLinkTo(request, {
    to: email,
    subject: 'Verify your Odin email',
    path: '/verify-email',
  });
  await page.goto(link);
  await expect(page.getByText('Email verified')).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
  await expect(banner).toBeHidden();

  await composer.fill(content);
  await page.getByRole('button', { name: 'Post', exact: true }).click();
  await expect(page.getByText('Post published')).toBeVisible();
  await expect(composer).toHaveValue('');

  const feed = page.getByRole('region', { name: 'Feed' });
  await expect(feed.getByRole('article').first()).toContainText(content);

  // The post comes back from the API, not just from local state.
  await page.reload();
  await expect(feed.getByRole('article').first()).toContainText(content);
});
