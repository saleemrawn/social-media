import { expect, test } from '@playwright/test';
import type { Browser, Page } from '@playwright/test';
import { logIn, uniqueUsername } from './accounts';

/** A page in a browser context of its own, so two users can be signed in side by side. */
async function newUserPage(browser: Browser): Promise<Page> {
  return (await browser.newContext()).newPage();
}

/** Opens Settings on its Privacy tab. */
async function openPrivacySettings(page: Page): Promise<void> {
  await page.goto('/settings');
  await page.getByRole('tab', { name: 'Privacy' }).click();
}

function privateSwitch(page: Page) {
  return page.getByRole('switch', { name: 'Private account' });
}

// The seed makes alice public and never links her to carol. The test makes her public again
// and has carol unfollow at the end, leaving that state for the other specs.
test('flow 4: alice goes private, carol requests, alice accepts, and carol sees her posts', async ({
  browser,
}) => {
  const postText = `A post for followers only ${uniqueUsername()}`;
  const alice = await newUserPage(browser);
  const carol = await newUserPage(browser);
  await logIn(alice, 'alice');
  await logIn(carol, 'carol');

  await alice.getByRole('textbox', { name: "What's happening?" }).fill(postText);
  await alice.getByRole('button', { name: 'Post', exact: true }).click();
  await expect(alice.getByText('Post published')).toBeVisible();

  await openPrivacySettings(alice);
  await expect(privateSwitch(alice)).not.toBeChecked();
  await privateSwitch(alice).click();
  await expect(alice.getByText('Your account is now private')).toBeVisible();
  await expect(privateSwitch(alice)).toBeChecked();

  await carol.goto('/alice');
  await expect(carol.getByRole('heading', { name: 'These posts are protected' })).toBeVisible();
  await carol.getByRole('button', { name: 'Request to follow' }).click();
  await expect(carol.getByRole('button', { name: 'Requested' })).toBeVisible();

  await alice.goto('/notifications');
  await alice.getByRole('tab', { name: 'Follow requests' }).click();
  const requests = alice.getByRole('region', { name: 'Follow requests' });
  await requests.getByRole('button', { name: 'Accept @carol' }).click();
  await expect(requests.getByRole('status')).toHaveText('Accepted');

  await carol.reload();
  await expect(carol.getByRole('button', { name: 'Following' })).toBeVisible();
  await expect(carol.getByRole('region', { name: 'Posts' })).toContainText(postText);

  await carol.getByRole('button', { name: 'Following' }).click();
  await expect(carol.getByRole('button', { name: 'Request to follow' })).toBeVisible();
  await expect(carol.getByRole('heading', { name: 'These posts are protected' })).toBeVisible();

  await openPrivacySettings(alice);
  await privateSwitch(alice).click();
  const dialog = alice.getByRole('dialog', { name: 'Make your account public?' });
  await dialog.getByRole('button', { name: 'Make public' }).click();
  await expect(alice.getByText('Your account is now public')).toBeVisible();

  // The setting comes back from the API, not just from local state.
  await alice.reload();
  await alice.getByRole('tab', { name: 'Privacy' }).click();
  await expect(privateSwitch(alice)).not.toBeChecked();
});

// The seed never links its fixed accounts, blocks included. The test unblocks at the end.
test('alice blocks bob, then unblocks him from her blocked accounts', async ({ page }) => {
  await logIn(page, 'alice');

  await page.goto('/bob');
  await page.getByRole('button', { name: 'Block @bob' }).click();
  const dialog = page.getByRole('dialog', { name: 'Block @bob?' });
  await dialog.getByRole('button', { name: 'Block', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'You blocked @bob' })).toBeVisible();

  await openPrivacySettings(page);
  const blocked = page.getByRole('region', { name: 'Blocked accounts' });
  await expect(blocked.getByRole('link', { name: /@bob/ })).toBeVisible();
  await blocked.getByRole('button', { name: 'Unblock @bob' }).click();
  await expect(blocked.getByRole('status')).toHaveText('Unblocked');

  await page.goto('/bob');
  await expect(page.getByRole('button', { name: 'Follow', exact: true })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Posts' })).toBeVisible();
});
