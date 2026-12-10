import { expect, test } from '@playwright/test';
import { SEED_PASSWORD } from './env';

test('serves the app shell with the main navigation', async ({ page }) => {
  await page.goto('/');

  const nav = page.getByRole('navigation', { name: 'Main' });
  await expect(nav.getByRole('link', { name: 'Home' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 1, name: 'Home' })).toBeVisible();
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
