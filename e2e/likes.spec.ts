import { expect, test } from '@playwright/test';
import { uniqueUsername } from './accounts';
import { SEED_PASSWORD } from './env';

// carol likes a post of her own (self-likes are allowed, spec 5.6), so no seeded like interferes.
test('likes a post from the feed, keeps the like after a reload and unlikes it', async ({
  page,
}) => {
  const postText = `A post to like ${uniqueUsername()}`;

  await page.goto('/login');
  await page.getByLabel('Email or username').fill('carol');
  await page.getByLabel('Password', { exact: true }).fill(SEED_PASSWORD);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Home' })).toBeVisible();

  await page.getByRole('textbox', { name: "What's happening?" }).fill(postText);
  await page.getByRole('button', { name: 'Post', exact: true }).click();
  const post = page
    .getByRole('region', { name: 'Feed' })
    .getByRole('article')
    .filter({ hasText: postText });
  const likeButton = post.getByRole('button', { name: /^Like, / });

  await expect(likeButton).toHaveAccessibleName('Like, 0 likes');
  await likeButton.click();
  await expect(likeButton).toHaveAttribute('aria-pressed', 'true');
  await expect(likeButton).toHaveAccessibleName('Like, 1 like');

  // The like comes back from the API, not just from local state.
  await page.reload();
  await expect(likeButton).toHaveAttribute('aria-pressed', 'true');
  await expect(likeButton).toHaveAccessibleName('Like, 1 like');

  await likeButton.click();
  await expect(likeButton).toHaveAttribute('aria-pressed', 'false');
  await expect(likeButton).toHaveAccessibleName('Like, 0 likes');
  await page.reload();
  await expect(likeButton).toHaveAccessibleName('Like, 0 likes');
});
