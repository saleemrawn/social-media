import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { logInWith, logOut, registerAccount } from './accounts';
import { latestLinkTo } from './mailpit';

const NEW_PASSWORD = 'Brand-new-password1';

const homeHeading = (page: Page) => page.getByRole('heading', { level: 1, name: 'Home' });
const loginHeading = (page: Page) =>
  page.getByRole('heading', { level: 1, name: 'Log in to Odin' });

/** The old password is refused and the new one signs in (flows 6 and 7). */
async function expectOnlyNewPasswordWorks(page: Page, identifier: string, oldPassword: string) {
  await logInWith(page, identifier, oldPassword);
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
  await page.goto('/login');
  await logInWith(page, account.email, account.password);
  await expect(homeHeading(page)).toBeVisible();

  await page.goto('/settings');
  await page.getByRole('tab', { name: 'Account' }).click();
  const deactivate = page.getByRole('form', { name: 'Deactivate' });
  await deactivate.getByLabel('Current password', { exact: true }).fill(account.password);
  await deactivate.getByRole('button', { name: 'Deactivate account' }).click();
  await page
    .getByRole('dialog', { name: 'Deactivate your account?' })
    .getByRole('button', { name: 'Deactivate' })
    .click();
  await expect(loginHeading(page)).toBeVisible();
  await expect(page.getByText('Account deactivated')).toBeVisible();

  await logInWith(page, account.email, account.password);

  await expect(page).toHaveURL(/\/reactivate$/);
  await expect(page.getByLabel('Email', { exact: true })).toHaveValue(account.email);
  await page.getByLabel('Current password', { exact: true }).fill(account.password);
  await page.getByLabel('New password', { exact: true }).fill(NEW_PASSWORD);
  await page.getByLabel('Confirm new password', { exact: true }).fill(NEW_PASSWORD);
  await page.getByRole('button', { name: 'Reactivate account' }).click();
  // Signing in again returns to the page the session ended on.
  await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();

  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Home' }).click();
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
