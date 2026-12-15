import { expect, test } from '@playwright/test';
import { logIn } from './accounts';
import { TINY_PNG } from './images';

test('carol posts an image with alt text, finds it in her feed after a reload and views it', async ({
  page,
}) => {
  const stamp = Date.now();
  const content = `A tiny picture ${stamp}`;
  const alt = `A single pixel ${stamp}`;
  await logIn(page, 'carol');

  await page
    .getByLabel('Choose images')
    .setInputFiles({ name: 'pixel.png', mimeType: 'image/png', buffer: TINY_PNG });
  await page.getByRole('button', { name: 'Alt text for image 1' }).click();
  const describe = page.getByRole('dialog', { name: 'Describe image 1' });
  await describe.getByLabel('Description').fill(alt);
  await describe.getByRole('button', { name: 'Save' }).click();
  await expect(describe).toBeHidden();

  await page.getByRole('textbox', { name: "What's happening?" }).fill(content);
  const posted = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === '/api/posts' && response.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Post', exact: true }).click();
  expect((await posted).status()).toBe(201);
  await expect(page.getByRole('list', { name: 'Attached images' })).toBeHidden();

  // The post comes back from the API with its stored image, not the local preview.
  await page.reload();
  const post = page
    .getByRole('region', { name: 'Feed' })
    .getByRole('article')
    .filter({ hasText: content });
  const image = post.getByAltText(alt);
  await expect(image).toHaveAttribute('src', /^\/uploads\/posts\/[^/]+\.webp$/);
  // Loaded, not just in the DOM: a broken image has no natural size.
  await expect(image).toHaveJSProperty('naturalWidth', 1);
  const src = (await image.getAttribute('src')) ?? '';
  const file = await page.request.get(src);
  expect(file.headers()['content-type']).toBe('image/webp');

  await post.getByRole('button', { name: `View image 1: ${alt}` }).click();
  const viewer = page.getByRole('dialog', { name: 'Image 1 of 1' });
  await expect(viewer.getByAltText(alt)).toBeVisible();
  await expect(viewer).toContainText(alt);
  await viewer.getByRole('button', { name: 'Close' }).click();
  await expect(viewer).toBeHidden();
});
