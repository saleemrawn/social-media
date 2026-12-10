import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import type { DeactivateRequest } from '@odin/shared';
import { registerAccount } from './accounts';
import { latestLinkTo } from './mailpit';

const NEW_PASSWORD = 'brand-new-password';

const homeHeading = (page: Page) => page.getByRole('heading', { level: 1, name: 'Home' });
const loginHeading = (page: Page) =>
  page.getByRole('heading', { level: 1, name: 'Log in to Odin' });

async function logIn(page: Page, identifier: string, password: string) {
  await page.getByLabel('Email or username').fill(identifier);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Log in' }).click();
}

async function logOut(page: Page) {
  await page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('button', { name: 'Log out' })
    .click();
  await expect(loginHeading(page)).toBeVisible();
}

/** The old password is refused and the new one signs in (flows 6 and 7). */
async function expectOnlyNewPasswordWorks(page: Page, identifier: string, oldPassword: string) {
  await logIn(page, identifier, oldPassword);
  await expect(page.getByRole('alert')).toHaveText('Incorrect email/username or password');

  await page.getByLabel('Password', { exact: true }).fill(NEW_PASSWORD);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(homeHeading(page)).toBeVisible();
}

test('flow 6: a deactivated account logs in, is sent to /reactivate and comes back', async ({
  page,
  request,
}) => {
  const account = await registerAccount(request);
  // Settings → Deactivate arrives in B16; until then the API deactivates the account.
  const deactivate: DeactivateRequest = { currentPassword: account.password };
  const deactivated = await request.post('/api/me/deactivate', {
    data: deactivate,
    headers: { Authorization: `Bearer ${account.accessToken}` },
  });
  expect(deactivated.status()).toBe(204);

  await page.goto('/login');
  await logIn(page, account.email, account.password);

  await expect(page).toHaveURL(/\/reactivate$/);
  await expect(page.getByLabel('Email', { exact: true })).toHaveValue(account.email);
  await page.getByLabel('Current password', { exact: true }).fill(account.password);
  await page.getByLabel('New password', { exact: true }).fill(NEW_PASSWORD);
  await page.getByLabel('Confirm new password', { exact: true }).fill(NEW_PASSWORD);
  await page.getByRole('button', { name: 'Reactivate account' }).click();
  await expect(homeHeading(page)).toBeVisible();

  await logOut(page);
  await expectOnlyNewPasswordWorks(page, account.email, account.password);
});

test('flow 7: a forgotten password is reset through the emailed link', async ({
  page,
  request,
}) => {
  const account = await registerAccount(request);

  await page.goto('/login');
  await page.getByRole('link', { name: 'Forgot password?' }).click();
  await page.getByLabel('Email', { exact: true }).fill(account.email);
  await page.getByLabel('Username', { exact: true }).fill(account.username);
  await page.getByRole('button', { name: 'Send reset link' }).click();
  await expect(page.getByRole('status')).toHaveText(
    "If an account matches, we've emailed a reset link.",
  );

  const link = await latestLinkTo(request, {
    to: account.email,
    subject: 'Reset your Odin password',
    path: '/reset-password',
  });
  await page.goto(link);
  // The token leaves the address bar as soon as the page has read it (spec 5.9).
  await expect(page).toHaveURL(/\/reset-password$/);

  await page.getByLabel('New password', { exact: true }).fill(NEW_PASSWORD);
  await page.getByLabel('Confirm new password', { exact: true }).fill(NEW_PASSWORD);
  await page.getByRole('button', { name: 'Reset password' }).click();
  await expect(loginHeading(page)).toBeVisible();
  await expect(page.getByText('Password reset — log in with your new password')).toBeVisible();

  await expectOnlyNewPasswordWorks(page, account.username, account.password);
});
