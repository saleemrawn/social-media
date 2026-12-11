import { expect, test } from '@playwright/test';
import { logIn } from './accounts';

// The seed never links its fixed accounts, blocks included, so alice starts out not blocking
// bob. The test unblocks at the end, leaving that state for later flows.
test('flow 5: alice blocks bob, who then finds her account unavailable', async ({ browser }) => {
  const alice = await (await browser.newContext()).newPage();
  const bob = await (await browser.newContext()).newPage();
  await logIn(alice, 'alice');
  await logIn(bob, 'bob');

  await alice.goto('/bob');
  await alice.getByRole('button', { name: 'Block @bob' }).click();
  const dialog = alice.getByRole('dialog', { name: 'Block @bob?' });
  await dialog.getByRole('button', { name: 'Block', exact: true }).click();
  await expect(alice.getByRole('heading', { name: 'You blocked @bob' })).toBeVisible();
  await expect(alice.getByRole('tablist')).toBeHidden();

  // The block comes back from the API, not just from local state.
  await alice.reload();
  await expect(alice.getByRole('heading', { name: 'You blocked @bob' })).toBeVisible();

  await bob.goto('/alice');
  await expect(bob.getByRole('heading', { name: 'This account is unavailable' })).toBeVisible();

  await alice.getByRole('button', { name: 'Unblock' }).click();
  await expect(alice.getByRole('button', { name: 'Follow', exact: true })).toBeVisible();
  await expect(alice.getByRole('tab', { name: 'Posts' })).toBeVisible();

  await bob.reload();
  await expect(bob.getByRole('region', { name: 'Profile' })).toContainText('@alice');
});
