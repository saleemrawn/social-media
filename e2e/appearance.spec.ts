import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { logIn, logOut } from './accounts';

/** The theme is per device, and each test gets a fresh browser context: nothing to restore. */

async function openAppearance(page: Page): Promise<void> {
  await page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name: 'Settings' })
    .click();
  await page.getByRole('tab', { name: 'Appearance' }).click();
  await expect(page.getByRole('group', { name: 'Theme' })).toBeVisible();
}

const html = (page: Page) => page.locator('html');

/** The body background (`bg-canvas`) as Chromium computes it: Ash in light, Raven in dark. */
const ASH = 'rgb(236, 234, 242)';
const RAVEN = 'rgb(22, 19, 42)';

test('a chosen dark theme applies at once, survives a reload and stays after logging out', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await logIn(page, 'carol');
  await openAppearance(page);
  await expect(page.getByRole('radio', { name: 'System' })).toBeChecked();
  await expect(html(page)).not.toHaveClass(/\bdark\b/);
  await expect(page.locator('body')).toHaveCSS('background-color', ASH);

  await page.getByRole('radio', { name: 'Dark' }).check();
  await expect(html(page)).toHaveClass(/\bdark\b/);
  // `dark:` styles follow the class, though the device still prefers light.
  await expect(page.locator('body')).toHaveCSS('background-color', RAVEN);

  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
  await expect(html(page)).toHaveClass(/\bdark\b/);

  await logOut(page);
  await expect(html(page)).toHaveClass(/\bdark\b/);

  // The script in index.html applies it on its own, before the app loads: no flash.
  await page.route('**/src/main.tsx', (route) => route.abort());
  await page.goto('/login');
  await expect(html(page)).toHaveClass(/\bdark\b/);
});

test('System follows the device until a theme is chosen', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await logIn(page, 'carol');
  await expect(html(page)).toHaveClass(/\bdark\b/);

  await page.emulateMedia({ colorScheme: 'light' });
  await expect(html(page)).not.toHaveClass(/\bdark\b/);

  await openAppearance(page);
  await page.getByRole('radio', { name: 'Light' }).check();
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(html(page)).not.toHaveClass(/\bdark\b/);

  await page.getByRole('radio', { name: 'System' }).check();
  await expect(html(page)).toHaveClass(/\bdark\b/);
});
