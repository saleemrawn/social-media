import { expect, test } from '@playwright/test';
import { SEED_PASSWORD } from './env';

test('serves the app and sends a signed-out visitor to the login page', async ({ page }) => {
  await page.goto('/');

  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Log in to Odin' })).toBeVisible();
});

test('reaches the API and the seeded database through the web server proxy', async ({
  request,
}) => {
  const health = await request.get('/api/health');
  const login = await request.post('/api/auth/login', {
    data: { identifier: 'alice', password: SEED_PASSWORD },
  });

  expect(health.ok()).toBe(true);
  expect(login.ok()).toBe(true);
  expect(await login.json()).toMatchObject({ accessToken: expect.any(String) });
});
