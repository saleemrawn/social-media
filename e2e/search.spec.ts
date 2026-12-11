import { expect, test } from '@playwright/test';
import { logIn } from './accounts';

test('finds an account by search, opens its profile and comes back to the results', async ({
  page,
}) => {
  await logIn(page, 'carol');

  await page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name: 'Search' })
    .click();
  await expect(page.getByRole('heading', { level: 1, name: 'Search' })).toBeVisible();
  await page.getByRole('searchbox', { name: 'Search people' }).fill('alice');

  const results = page.getByRole('region', { name: 'Search results' });
  await expect(page).toHaveURL(/\/search\?q=alice$/);
  await results.getByRole('link', { name: /@alice$/ }).click();
  await expect(page).toHaveURL(/\/alice$/);
  await expect(page.getByRole('tab', { name: 'Posts' })).toBeVisible();

  // The query lives in the URL, so Back restores the search.
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page.getByRole('searchbox', { name: 'Search people' })).toHaveValue('alice');
  await expect(results.getByRole('link', { name: /@alice$/ })).toBeVisible();
});
