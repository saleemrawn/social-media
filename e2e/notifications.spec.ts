import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { logIn } from './accounts';
import { watchSocket } from './realtime';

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
// alice keeps the app open throughout, so the follows reach her live (spec section 8). Both
// log in once: the login limit is per identifier, and other specs log in as them too.
test('a follow shows up live as a new notification, which opening the list marks read', async ({
  browser,
}) => {
  const carol = await browser.newPage();
  const alice = await browser.newPage();
  await logIn(carol, 'carol');
  await carol.goto('/alice');
  const follow = carol.getByRole('button', { name: 'Follow', exact: true });
  const following = carol.getByRole('button', { name: 'Following' });
  await expect(follow).toBeVisible();

  const homeSocket = watchSocket(alice);
  await logIn(alice, 'alice');
  await homeSocket.connected;

  // On Home, the badge takes the count the server pushes.
  const pushedCount = homeSocket.nextEvent<{ count: number }>('notification:unread_count');
  await follow.click();
  await expect(following).toBeVisible();
  const { count: unreadBefore } = await pushedCount;
  expect(unreadBefore).toBeGreaterThan(0);
  await expect.poll(() => unreadCount(alice)).toBe(unreadBefore);

  const nav = alice.getByRole('navigation', { name: 'Main' });
  await nav.getByRole('link', { name: UNREAD_LINK }).click();
  const newFollow = followFrom(alice, 'carol');
  await expect(newFollow).toHaveCount(1);
  await expect(newFollow.getByText('New', { exact: true })).toBeAttached();

  // Opening the list marked what it shows read, so the badge drops and, after a reload, the
  // follow is no longer new.
  await expect.poll(() => unreadCount(alice)).toBeLessThan(unreadBefore);
  await alice.reload();
  await expect(followFrom(alice, 'carol')).toHaveCount(1);
  await expect(followFrom(alice, 'carol').getByText('New', { exact: true })).toHaveCount(0);

  await following.click();
  await expect(follow).toBeVisible();
  const listSocket = watchSocket(alice);
  await alice.reload();
  await listSocket.connected;
  const list = alice.getByRole('region', { name: 'Notifications' });
  await expect(list.getByRole('article').first()).toBeVisible();
  await expect(followFrom(alice, 'carol')).toHaveCount(0);

  // With the list open, a new follow appears at the top without a reload.
  await follow.click();
  const newest = list.getByRole('article').first();
  await expect(newest).toContainText('followed you');
  await expect(newest.locator('a[href="/carol"]').first()).toBeAttached();
  await expect(newest.getByText('New', { exact: true })).toBeAttached();

  await following.click();
  await expect(follow).toBeVisible();
  await carol.close();
  await alice.close();
});
