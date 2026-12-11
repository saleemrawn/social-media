import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { logIn } from './accounts';

// Chrome puts a space before the comma: the unread text is a separate, visually hidden span.
const UNREAD_LINK = /^Notifications ?, (\d+) unread$/;

/** The unread count the Notifications nav link announces (0 when it has no badge). */
async function unreadCount(page: Page): Promise<number> {
  const link = page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name: /^Notifications/ });
  const match = /(\d+) unread/.exec((await link.textContent()) ?? '');
  return match ? Number(match[1]) : 0;
}

function followFrom(page: Page, username: string): Locator {
  return page
    .getByRole('region', { name: 'Notifications' })
    .getByRole('article')
    .filter({ has: page.locator(`a[href="/${username}"]`) })
    .filter({ hasText: 'followed you' });
}

// The seed never makes its fixed accounts follow each other, so carol's follow is alice's
// only notification from her. carol unfollows at the end, which removes it again (spec 5.7).
test('a follow shows up as a new notification, which opening the list marks read', async ({
  browser,
}) => {
  const carol = await browser.newPage();
  const alice = await browser.newPage();

  await logIn(carol, 'carol');
  await carol.goto('/alice');
  await carol.getByRole('button', { name: 'Follow', exact: true }).click();
  await expect(carol.getByRole('button', { name: 'Following' })).toBeVisible();

  await logIn(alice, 'alice');
  const nav = alice.getByRole('navigation', { name: 'Main' });
  await expect(nav.getByRole('link', { name: UNREAD_LINK })).toBeVisible();
  const unreadBefore = await unreadCount(alice);

  await nav.getByRole('link', { name: UNREAD_LINK }).click();
  const follow = followFrom(alice, 'carol');
  await expect(follow).toHaveCount(1);
  await expect(follow.getByText('New', { exact: true })).toBeAttached();

  // Opening the list marked what it shows read, so the badge drops and, after a reload, the
  // follow is no longer new.
  await expect.poll(() => unreadCount(alice)).toBeLessThan(unreadBefore);
  await alice.reload();
  await expect(followFrom(alice, 'carol')).toHaveCount(1);
  await expect(followFrom(alice, 'carol').getByText('New', { exact: true })).toHaveCount(0);

  await carol.getByRole('button', { name: 'Following' }).click();
  await expect(carol.getByRole('button', { name: 'Follow', exact: true })).toBeVisible();
  await alice.reload();
  const list = alice.getByRole('region', { name: 'Notifications' });
  await expect(list.getByRole('article').first()).toBeVisible();
  await expect(followFrom(alice, 'carol')).toHaveCount(0);

  await carol.close();
  await alice.close();
});
