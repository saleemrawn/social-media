import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { logIn } from './accounts';

/** A real 1×1 PNG: the API checks an avatar's bytes and processes it with sharp. */
const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);
/** Avatars are processed to 400×400 (spec section 9). */
const AVATAR_SIZE_PX = 400;

async function openSettings(page: Page): Promise<void> {
  await page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name: 'Settings' })
    .click();
  await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
}

/** Saves the profile form, waiting for the API rather than the toast (an earlier one may linger). */
async function saveProfile(page: Page): Promise<void> {
  const saved = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === '/api/me' && response.request().method() === 'PATCH',
  );
  await page.getByRole('button', { name: 'Save' }).click();
  expect((await saved).ok()).toBe(true);
}

// carol's seeded name and bio are restored at the end, for the specs that run after this one.
test('edits the display name and bio, finds them on the profile, then restores them', async ({
  page,
}) => {
  await logIn(page, 'carol');
  await openSettings(page);
  const displayName = page.getByLabel('Display name', { exact: true });
  const bio = page.getByLabel('Bio', { exact: true });
  await expect(displayName).not.toHaveValue('');
  const original = { displayName: await displayName.inputValue(), bio: await bio.inputValue() };
  const edited = {
    displayName: 'Carol Settings',
    bio: `Edited by the settings spec ${Date.now()}`,
  };

  await displayName.fill(edited.displayName);
  await bio.fill(edited.bio);
  await saveProfile(page);
  await expect(page.getByText('Profile saved')).toBeVisible();

  await page.goto('/carol');
  await expect(page.getByRole('heading', { level: 1, name: edited.displayName })).toBeVisible();
  await expect(page.getByText(edited.bio)).toBeVisible();

  await openSettings(page);
  await expect(displayName).toHaveValue(edited.displayName);
  await displayName.fill(original.displayName);
  await bio.fill(original.bio);
  await saveProfile(page);

  await page.reload();
  await expect(displayName).toHaveValue(original.displayName);
  await expect(bio).toHaveValue(original.bio);
});

// carol starts with her seeded avatar and ends with none, which no later spec relies on; the
// next run's seed gives it back.
test('replaces the seeded avatar, which shows in the account block, then removes it', async ({
  page,
}) => {
  await logIn(page, 'carol');
  await openSettings(page);
  const avatars = page.locator('img[src^="/uploads/avatars/"]');
  const seededAvatars = page.locator('img[src$="-seed.webp"]');
  // The settings preview and the account block.
  await expect(seededAvatars).toHaveCount(2);

  await page
    .getByLabel('Choose avatar image')
    .setInputFiles({ name: 'avatar.png', mimeType: 'image/png', buffer: TINY_PNG });

  await expect(page.getByText('Avatar updated')).toBeVisible();
  await expect(seededAvatars).toHaveCount(0);
  await expect(avatars).toHaveCount(2);
  await expect(avatars.first()).toHaveJSProperty('naturalWidth', AVATAR_SIZE_PX);

  await page.reload();
  await expect(avatars).toHaveCount(2);

  await page.getByRole('button', { name: 'Remove avatar' }).click();
  await expect(page.getByText('Avatar removed')).toBeVisible();
  await expect(avatars).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Remove avatar' })).toBeHidden();
});
