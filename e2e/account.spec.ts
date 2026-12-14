import { expect, test } from '@playwright/test';
import type { APIRequestContext, Page } from '@playwright/test';
import { logInWith, logOut, registerAccount } from './accounts';
import type { Account } from './accounts';
import { latestLinkTo } from './mailpit';

const NEW_PASSWORD = 'Brand-new-password1';
const VERIFY_SUBJECT = 'Verify your Odin email';
const LOGIN_ERROR = 'Incorrect email/username or password';

const homeHeading = (page: Page) => page.getByRole('heading', { level: 1, name: 'Home' });
const settingsHeading = (page: Page) => page.getByRole('heading', { level: 1, name: 'Settings' });

async function openAccountSettings(page: Page): Promise<void> {
  await page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name: 'Settings' })
    .click();
  await expect(settingsHeading(page)).toBeVisible();
  await page.getByRole('tab', { name: 'Account' }).click();
}

/** Opens the newest verification link sent to `to`. */
async function openVerificationLink(
  page: Page,
  request: APIRequestContext,
  to: string,
): Promise<void> {
  const link = await latestLinkTo(request, { to, subject: VERIFY_SUBJECT, path: '/verify-email' });
  await page.goto(link);
}

/** `rejected` is refused on the login page, then `accepted` signs in. */
async function expectOnlyLogInWorks(
  page: Page,
  rejected: { identifier: string; password: string },
  accepted: { identifier: string; password: string },
): Promise<void> {
  await logInWith(page, rejected.identifier, rejected.password);
  await expect(page.getByRole('alert')).toHaveText(LOGIN_ERROR);
  await logInWith(page, accepted.identifier, accepted.password);
  // Signing in returns to the page logged out from, so look for the signed-in layout instead.
  await expect(
    page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Log out' }),
  ).toBeVisible();
}

/**
 * A fresh account, verified, since only a verified address gets a pending change (spec 5.10).
 * One account serves the whole file: registration is limited to 5 an hour per IP. It registers
 * through `request`, whose cookies aren't the page's, so the page opens the link signed out.
 */
async function verifiedAccount(page: Page, request: APIRequestContext): Promise<Account> {
  const account = await registerAccount(request);
  await openVerificationLink(page, request, account.email);
  await expect(page.getByRole('heading', { level: 1, name: 'Log in to Odin' })).toBeVisible();
  await logInWith(page, account.username, account.password);
  await expect(homeHeading(page)).toBeVisible();
  return account;
}

test('flow 8 and a password change: the new email and password work, the old ones fail', async ({
  page,
  request,
}) => {
  const account = await verifiedAccount(page, request);
  const newEmail = `new.${account.email}`;

  // Flow 8: the new address waits as pending until its link is opened.
  await openAccountSettings(page);
  const emailForm = page.getByRole('form', { name: 'Email' });
  await emailForm.getByLabel('New email', { exact: true }).fill(newEmail);
  await emailForm.getByLabel('Current password', { exact: true }).fill(account.password);
  await emailForm.getByRole('button', { name: 'Change email' }).click();
  await expect(page.getByRole('region', { name: 'Email' })).toContainText(`Pending: ${newEmail}`);

  await openVerificationLink(page, request, newEmail);
  await expect(homeHeading(page)).toBeVisible();
  await logOut(page);
  await expectOnlyLogInWorks(
    page,
    { identifier: account.email, password: account.password },
    { identifier: newEmail, password: account.password },
  );

  // The change revokes every refresh token and sets a new cookie while holding the refresh
  // lock, so this tab stays signed in, and a reload restores the session from the new cookie.
  await openAccountSettings(page);
  const passwordForm = page.getByRole('form', { name: 'Password' });
  await passwordForm.getByLabel('Current password', { exact: true }).fill(account.password);
  await passwordForm.getByLabel('New password', { exact: true }).fill(NEW_PASSWORD);
  await passwordForm.getByLabel('Confirm new password', { exact: true }).fill(NEW_PASSWORD);
  await passwordForm.getByRole('button', { name: 'Change password' }).click();
  await expect(page.getByText('Password changed. Other devices were signed out')).toBeVisible();

  await page.reload();
  await expect(settingsHeading(page)).toBeVisible();
  await logOut(page);
  await expectOnlyLogInWorks(
    page,
    { identifier: account.username, password: account.password },
    { identifier: account.username, password: NEW_PASSWORD },
  );
});
