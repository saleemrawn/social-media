import { expect, test } from '@playwright/test';
import type { Browser, Page } from '@playwright/test';
import { logIn, uniqueUsername } from './accounts';
import { UNREAD_LINK, unreadCount } from './nav';
import { watchSocket } from './realtime';

/** A page in a browser context of its own, so two users can be signed in side by side. */
async function newUserPage(browser: Browser): Promise<Page> {
  return (await browser.newContext()).newPage();
}

/** Publishes `text` from the Home composer. */
async function publish(page: Page, text: string): Promise<void> {
  await page.getByRole('textbox', { name: "What's happening?" }).fill(text);
  await page.getByRole('button', { name: 'Post', exact: true }).click();
  await expect(page.getByText('Post published')).toBeVisible();
}

function feedPost(page: Page, text: string) {
  return page.getByRole('region', { name: 'Feed' }).getByRole('article').filter({ hasText: text });
}

// The seed never links its fixed accounts, so bob starts out not following alice. He
// unfollows at the end, leaving that state for the other specs.
test('flow 2: bob follows alice, alice posts, and bob sees the new posts banner and the post', async ({
  browser,
}) => {
  const postText = `A post for the banner ${uniqueUsername()}`;
  const alice = await newUserPage(browser);
  const bob = await newUserPage(browser);
  await logIn(alice, 'alice');
  await logIn(bob, 'bob');

  await bob.goto('/alice');
  const follow = bob.getByRole('button', { name: 'Follow', exact: true });
  const following = bob.getByRole('button', { name: 'Following' });
  await follow.click();
  await expect(following).toBeVisible();

  const bobSocket = watchSocket(bob);
  await bob.goto('/');
  await bobSocket.connected;
  await expect(bob.getByRole('heading', { level: 1, name: 'Home' })).toBeVisible();
  const newPost = bobSocket.nextEvent<{ postId: string }>('feed:new_post');

  await publish(alice, postText);

  await newPost;
  const banner = bob.getByRole('button', { name: '1 new post' });
  await expect(banner).toBeVisible();
  await expect(feedPost(bob, postText)).toHaveCount(0);
  await banner.click();
  await expect(
    bob.getByRole('region', { name: 'Feed' }).getByRole('article').first(),
  ).toContainText(postText);
  await expect(banner).toBeHidden();

  await bob.goto('/alice');
  await following.click();
  await expect(follow).toBeVisible();
  await alice.context().close();
  await bob.context().close();
});

test('flow 3: bob likes and replies to a post of alice, who sees both live', async ({
  browser,
}) => {
  const tag = uniqueUsername();
  const postText = `A post to like and reply to ${tag}`;
  const replyText = `A reply from bob ${tag}`;
  const alice = await newUserPage(browser);
  const bob = await newUserPage(browser);

  const aliceSocket = watchSocket(alice);
  await logIn(alice, 'alice');
  await aliceSocket.connected;
  await logIn(bob, 'bob');

  // alice opens her new post's thread, where its like count is live.
  await publish(alice, postText);
  await feedPost(alice, postText).locator('header a[href^="/post/"]').click();
  await expect(alice).toHaveURL(/\/post\/[\w-]+$/);
  const postId = new URL(alice.url()).pathname.split('/').at(-1) ?? '';
  await aliceSocket.subscribedTo(postId);
  const aliceLike = alice
    .locator('article[aria-current="page"]')
    .getByRole('button', { name: /^Like, / });
  await expect(aliceLike).toHaveAccessibleName('Like, 0 likes');

  // bob likes it: alice's count moves without a reload, and her badge takes the pushed count.
  let pushedCount = aliceSocket.nextEvent<{ count: number }>('notification:unread_count');
  await bob.goto(`/post/${postId}`);
  const bobLike = bob
    .locator('article[aria-current="page"]')
    .getByRole('button', { name: /^Like, / });
  await bobLike.click();
  await expect(bobLike).toHaveAccessibleName('Like, 1 like');
  await expect(aliceLike).toHaveAccessibleName('Like, 1 like');
  await expect(aliceLike).toHaveAttribute('aria-pressed', 'false');
  const { count: afterLike } = await pushedCount;
  await expect.poll(() => unreadCount(alice)).toBe(afterLike);

  // bob replies: alice's badge goes up again.
  pushedCount = aliceSocket.nextEvent<{ count: number }>('notification:unread_count');
  await bob.getByRole('textbox', { name: 'Reply to @alice' }).fill(replyText);
  await bob.getByRole('button', { name: 'Reply', exact: true }).click();
  await expect(bob.getByText('Reply posted')).toBeVisible();
  const { count: afterReply } = await pushedCount;
  expect(afterReply).toBe(afterLike + 1);
  await expect.poll(() => unreadCount(alice)).toBe(afterReply);

  await alice
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name: UNREAD_LINK })
    .click();
  const fromBob = alice
    .getByRole('region', { name: 'Notifications' })
    .getByRole('article')
    .filter({ has: alice.locator('a[href="/bob"]') });
  await expect(
    fromBob.filter({ hasText: 'liked your post' }).filter({ hasText: postText }),
  ).toHaveCount(1);
  await expect(
    fromBob.filter({ hasText: 'replied to your post' }).filter({ hasText: replyText }),
  ).toHaveCount(1);

  await alice.context().close();
  await bob.context().close();
});

test('a post alice deletes turns into a tombstone in the thread bob has open', async ({
  browser,
}) => {
  const postText = `A post to delete live ${uniqueUsername()}`;
  const alice = await newUserPage(browser);
  const bob = await newUserPage(browser);
  await logIn(alice, 'alice');
  await logIn(bob, 'bob');

  await publish(alice, postText);
  const ownPost = feedPost(alice, postText);
  const path = await ownPost.locator('header a[href^="/post/"]').getAttribute('href');
  const postId = path?.split('/').at(-1) ?? '';

  const bobSocket = watchSocket(bob);
  await bob.goto(`/post/${postId}`);
  const opened = bob.locator('article[aria-current="page"]');
  const replyBox = bob.getByRole('textbox', { name: 'Reply to @alice' });
  await expect(opened).toContainText(postText);
  await expect(replyBox).toBeVisible();
  await bobSocket.subscribedTo(postId);

  await ownPost.getByRole('button', { name: 'Delete post' }).click();
  await alice
    .getByRole('dialog', { name: 'Delete post?' })
    .getByRole('button', { name: 'Delete', exact: true })
    .click();
  await expect(alice.getByText('Post deleted', { exact: true })).toBeVisible();
  await expect(ownPost).toHaveCount(0);

  // No reload and no navigation: bob stays where he is.
  await expect(opened).toHaveText('This post was deleted');
  await expect(replyBox).toBeHidden();
  await expect(bob).toHaveURL(new RegExp(`/post/${postId}$`));

  await alice.context().close();
  await bob.context().close();
});
