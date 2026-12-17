import { expect, test } from '@playwright/test';
import { logIn, uniqueUsername } from './accounts';
import { TINY_PNG } from './images';

const png = (name: string) => ({ name, mimeType: 'image/png', buffer: TINY_PNG });

// carol edits the images of a post of her own: removes one, describes another and adds a third.
test('edits the images of a post, and finds the result after a reload', async ({ page }) => {
  const tag = uniqueUsername();
  const described = `The one that stays ${tag}`;
  const added = `The new one ${tag}`;
  await logIn(page, 'carol');

  await page.getByLabel('Choose images').setInputFiles([png('a.png'), png('b.png')]);
  await page.getByRole('textbox', { name: "What's happening?" }).fill(`Two pictures ${tag}`);
  await page.getByRole('button', { name: 'Post', exact: true }).click();
  const post = page
    .getByRole('region', { name: 'Feed' })
    .getByRole('article')
    .filter({ hasText: tag });
  const grid = (name: string) => post.getByRole('group', { name });
  await expect(grid('2 images')).toBeVisible();
  const sourceOf = async (index: number) =>
    (await grid('2 images').locator('img').nth(index).getAttribute('src')) ?? '';
  const [removedSource, keptSource] = [await sourceOf(0), await sourceOf(1)];

  const describe = async (number: number, alt: string) => {
    await post.getByRole('button', { name: `Alt text for image ${number}` }).click();
    const dialog = page.getByRole('dialog', { name: `Describe image ${number}` });
    await dialog.getByLabel('Description').fill(alt);
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(dialog).toBeHidden();
  };
  await post.getByRole('button', { name: 'Edit post' }).click();
  await expect(post.getByRole('button', { name: 'Save' })).toBeDisabled();
  await post.getByRole('button', { name: 'Remove image 1' }).click();
  await describe(1, described);
  await post.getByLabel('Choose images').setInputFiles(png('c.png'));
  await describe(2, added);
  await post.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Post updated')).toBeVisible();
  await expect(post.getByRole('button', { name: 'Edit post' })).toBeFocused();

  // The edit comes back from the API, not just from local state.
  await page.reload();
  await expect(post).toContainText('edited');
  await expect(grid('2 images').locator('img')).toHaveCount(2);
  await expect(post.getByAltText(described)).toHaveAttribute('src', keptSource);
  const newImage = post.getByAltText(added);
  await expect(newImage).toHaveAttribute('src', /^\/uploads\/posts\/[^/]+\.webp$/);
  // Loaded, not just in the DOM: a broken image has no natural size.
  await expect(newImage).toHaveJSProperty('naturalWidth', 1);
  // Fetched outside the page, whose cache would still hold the removed image.
  expect((await page.request.get(removedSource)).headers()['content-type']).not.toBe('image/webp');
});
