import { expect, test } from '@playwright/test';
import { uniqueUsername } from './accounts';
import { SEED_PASSWORD } from './env';

// carol replies to a post of her own, published first so the thread holds only this reply.
test('replies to a post from its thread and sees the reply in the replies', async ({ page }) => {
  const tag = uniqueUsername();
  const postText = `A post to reply to ${tag}`;
  const replyText = `A reply ${tag}`;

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
  await post.getByRole('link', { name: '0 replies' }).click();
  await expect(page).toHaveURL(/\/post\/[\w-]+$/);

  const focused = page.locator('article[aria-current="page"]');
  await expect(focused).toContainText(postText);
  const replies = page.getByRole('region', { name: 'Replies' });
  await expect(replies.getByRole('heading', { name: 'No replies yet' })).toBeVisible();

  const replyBox = page.getByRole('textbox', { name: 'Reply to @carol' });
  await replyBox.fill(replyText);
  await page.getByRole('button', { name: 'Reply', exact: true }).click();
  await expect(page.getByText('Reply posted')).toBeVisible();
  await expect(replyBox).toHaveValue('');
  await expect(replies.getByRole('article').first()).toContainText(replyText);
  await expect(focused).toContainText('1 reply');

  // The reply comes back from the API, not just from local state.
  await page.reload();
  await expect(replies.getByRole('article').first()).toContainText(replyText);
  await expect(focused).toContainText('1 reply');
});
