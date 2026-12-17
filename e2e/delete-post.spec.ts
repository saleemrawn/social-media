import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { logIn, uniqueUsername } from './accounts';

async function publish(page: Page, content: string): Promise<Locator> {
  await page.getByRole('textbox', { name: "What's happening?" }).fill(content);
  await page.getByRole('button', { name: 'Post', exact: true }).click();
  const post = page
    .getByRole('region', { name: 'Feed' })
    .getByRole('article')
    .filter({ hasText: content });
  await expect(post).toBeVisible();
  return post;
}

async function reply(page: Page, content: string): Promise<Locator> {
  await page.getByRole('textbox', { name: 'Reply to @carol' }).fill(content);
  await page.getByRole('button', { name: 'Reply', exact: true }).click();
  const posted = page
    .getByRole('region', { name: 'Replies' })
    .getByRole('article')
    .filter({ hasText: content });
  await expect(posted).toBeVisible();
  return posted;
}

async function confirmDelete(page: Page, name: 'Delete post' | 'Delete reply'): Promise<void> {
  await page
    .getByRole('dialog', { name: `${name}?` })
    .getByRole('button', { name: 'Delete', exact: true })
    .click();
}

// carol deletes a new post of her own from the feed, where nothing is left of it.
test('deletes a post from the feed, and it stays gone after a reload', async ({ page }) => {
  const content = `Soon gone ${uniqueUsername()}`;
  await logIn(page, 'carol');
  const post = await publish(page, content);

  await post.getByRole('button', { name: 'Delete post' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
  await expect(post).toBeVisible();
  await post.getByRole('button', { name: 'Delete post' }).click();
  await confirmDelete(page, 'Delete post');

  await expect(page.getByText('Post deleted', { exact: true })).toBeVisible();
  await expect(post).toHaveCount(0);
  const feedItems = page.getByRole('region', { name: 'Feed' }).getByRole('listitem');
  await expect(feedItems.first()).toBeFocused();

  await page.reload();
  await expect(feedItems.first()).toBeVisible();
  await expect(post).toHaveCount(0);
});

// carol deletes one of two replies, then the post they answer, then the reply that kept it.
test('deletes replies and a post with a reply, which leaves a tombstone', async ({ page }) => {
  const tag = uniqueUsername();
  await logIn(page, 'carol');
  const post = await publish(page, `A thread ${tag}`);
  await post.getByRole('link', { name: '0 replies' }).click();
  const kept = await reply(page, `Keep this ${tag}`);
  const unwanted = await reply(page, `Drop this ${tag}`);
  const focused = page.locator('article[aria-current="page"]');
  await expect(focused).toContainText('2 replies');

  await unwanted.getByRole('button', { name: 'Delete reply' }).click();
  await confirmDelete(page, 'Delete reply');
  await expect(unwanted).toHaveCount(0);
  await expect(focused).toContainText('1 reply');

  await focused.getByRole('button', { name: 'Delete post' }).click();
  await confirmDelete(page, 'Delete post');
  await expect(focused).toContainText('This post was deleted');
  await expect(focused).toBeFocused();
  await expect(page.getByRole('form', { name: 'Reply' })).toHaveCount(0);

  // The server agrees: a tombstone with the one reply.
  await page.reload();
  await expect(focused).toContainText('This post was deleted');
  await expect(page.getByRole('region', { name: 'Replies' }).getByRole('article')).toHaveCount(1);

  // Without its last reply the post is gone, and so is the page the reply was on.
  await kept.getByRole('link', { name: '0 replies' }).click();
  await expect(focused).toContainText(`Keep this ${tag}`);
  await focused.getByRole('button', { name: 'Delete reply' }).click();
  await confirmDelete(page, 'Delete reply');
  await expect(page.getByRole('heading', { name: 'Post not found' })).toBeVisible();
});
