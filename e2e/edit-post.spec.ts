import { expect, test } from '@playwright/test';
import { logIn, uniqueUsername } from './accounts';

// carol edits a post of her own from the feed, then her reply to it from its thread.
test('edits a post and a reply, and finds both edits after a reload', async ({ page }) => {
  const tag = uniqueUsername();
  await logIn(page, 'carol');

  await page.getByRole('textbox', { name: "What's happening?" }).fill(`A frist draft ${tag}`);
  await page.getByRole('button', { name: 'Post', exact: true }).click();
  const post = page
    .getByRole('region', { name: 'Feed' })
    .getByRole('article')
    .filter({ hasText: tag });
  await post.getByRole('button', { name: 'Edit post' }).click();

  const postText = post.getByRole('textbox', { name: 'Post text' });
  await expect(postText).toBeFocused();
  await expect(postText).toHaveValue(`A frist draft ${tag}`);
  await expect(post.getByRole('button', { name: 'Save' })).toBeDisabled();
  await postText.fill(`A first draft ${tag}`);
  await post.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Post updated')).toBeVisible();
  await expect(post).toContainText(`A first draft ${tag}`);
  await expect(post).toContainText('edited');
  await expect(post.getByRole('button', { name: 'Edit post' })).toBeFocused();

  await post.getByRole('link', { name: '0 replies' }).click();
  await page.getByRole('textbox', { name: 'Reply to @carol' }).fill(`A hasty reply ${tag}`);
  await page.getByRole('button', { name: 'Reply', exact: true }).click();
  const reply = page.getByRole('region', { name: 'Replies' }).getByRole('article');
  await reply.getByRole('button', { name: 'Edit reply' }).click();
  await reply.getByRole('textbox', { name: 'Reply text' }).fill(`A careful reply ${tag}`);
  await reply.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Reply updated')).toBeVisible();

  // Both edits come back from the API, not just from local state.
  await page.reload();
  const focused = page.locator('article[aria-current="page"]');
  await expect(focused).toContainText(`A first draft ${tag}`);
  await expect(focused).toContainText('edited');
  await expect(reply).toContainText(`A careful reply ${tag}`);
  await expect(reply).toContainText('edited');
});
