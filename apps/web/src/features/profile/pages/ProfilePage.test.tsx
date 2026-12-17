import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, test } from 'vitest';
import type { FollowResponse, Paginated, PostDTO, Profile, UserReply } from '@odin/shared';
import {
  aCurrentUser,
  anUnavailablePost,
  aPost,
  aProfile,
  aUserReply,
  aUserSummary,
} from '@/test/fixtures';
import { renderRoute } from '@/test/renderRoute';
import { apiError, server } from '@/test/server';

const ALICE = aCurrentUser();
const BOB = aProfile();

const page = <T,>(items: T[], nextCursor: string | null = null): Paginated<T> => ({
  items,
  nextCursor,
});

/** Answers `GET /users/:username` from `profiles` (404 for anyone else). */
function serveProfiles(...profiles: Profile[]) {
  server.use(
    http.get('/api/users/:username', ({ params }) => {
      const profile = profiles.find(({ username }) => username === params.username);
      return profile ? HttpResponse.json(profile) : apiError(404, 'NOT_FOUND', 'User not found');
    }),
  );
}

/** Answers one profile tab's first page, counting the requests it gets. */
function serveTab<T>(tab: 'posts' | 'replies' | 'likes', items: T[], username = 'bob') {
  const calls = { count: 0 };
  server.use(
    http.get(`/api/users/${username}/${tab}`, () => {
      calls.count += 1;
      return HttpResponse.json(page(items));
    }),
  );
  return calls;
}

async function renderProfile(path = '/bob') {
  const result = renderRoute(path, { signedInAs: ALICE });
  await screen.findByRole('heading', { level: 1 });
  return result;
}

const tab = (name: string) => screen.getByRole('tab', { name });
const texts = (container: HTMLElement) =>
  within(container)
    .queryAllByRole('article')
    .map((article) => article.textContent);

describe('ProfilePage', () => {
  describe('header', () => {
    test('shows the name, username, bio, join date and counts', async () => {
      serveProfiles(BOB);
      serveTab('posts', []);
      await renderProfile();

      expect(
        await screen.findByRole('heading', { level: 1, name: 'Bob Builder' }),
      ).toBeInTheDocument();
      expect(screen.getByText('@bob')).toBeInTheDocument();
      expect(screen.getByText('Builds things.')).toBeInTheDocument();
      expect(screen.getByText('Joined March 2025')).toBeInTheDocument();
      expect(screen.getByText('3 posts')).toBeInTheDocument();
      expect(screen.getByRole('link', { name: '5 Following' })).toHaveAttribute(
        'href',
        '/bob/following',
      );
      expect(screen.getByRole('link', { name: '10 Followers' })).toHaveAttribute(
        'href',
        '/bob/followers',
      );
    });

    test('uses the singular for one post and one follower', async () => {
      serveProfiles(aProfile({ postCount: 1, followerCount: 1 }));
      serveTab('posts', []);
      await renderProfile();

      expect(await screen.findByText('1 post')).toBeInTheDocument();
      expect(screen.getByRole('link', { name: '1 Follower' })).toBeInTheDocument();
    });

    test('marks a private account, and someone who follows the viewer', async () => {
      serveProfiles(
        aProfile({ isPrivate: true, relationship: { following: true, followedBy: true } }),
      );
      serveTab('posts', []);
      await renderProfile();

      expect(await screen.findByRole('img', { name: 'Private account' })).toBeInTheDocument();
      expect(screen.getByText('Follows you')).toBeInTheDocument();
    });

    test('offers Edit profile instead of a follow button on your own profile', async () => {
      serveProfiles(aProfile({ id: ALICE.id, username: 'alice', displayName: 'Alice Liddell' }));
      serveTab('posts', [], 'alice');
      await renderProfile('/alice');

      expect(await screen.findByRole('link', { name: 'Edit profile' })).toHaveAttribute(
        'href',
        '/settings',
      );
      expect(screen.queryByRole('button', { name: /follow/i })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /block/i })).not.toBeInTheDocument();
    });
  });

  describe('tabs', () => {
    test("shows the user's posts on the Posts tab by default", async () => {
      serveProfiles(BOB);
      serveTab('posts', [aPost({ id: 'p1', content: 'First post' })]);
      await renderProfile();

      expect(await screen.findByText('First post')).toBeInTheDocument();
      expect(tab('Posts')).toHaveAttribute('aria-selected', 'true');
    });

    test('shows each reply below the post it answers on the Replies tab', async () => {
      serveProfiles(BOB);
      serveTab('posts', []);
      serveTab<UserReply>('replies', [aUserReply()]);
      await renderProfile();

      await userEvent.click(await screen.findByRole('tab', { name: 'Replies' }));

      const replies = await screen.findByRole('region', { name: 'Replies' });
      await within(replies).findByText('A reply');
      expect(texts(replies)).toEqual([
        expect.stringContaining('The parent post'),
        expect.stringContaining('A reply'),
      ]);
    });

    test('shows a placeholder for a reply to a post the viewer can not see', async () => {
      serveProfiles(BOB);
      serveTab('posts', []);
      serveTab<UserReply>('replies', [
        aUserReply({ parent: anUnavailablePost({ id: 'parent-1' }) }),
      ]);
      await renderProfile();

      await userEvent.click(await screen.findByRole('tab', { name: 'Replies' }));

      expect(await screen.findByText('This post is unavailable')).toBeInTheDocument();
      expect(screen.getByText('A reply')).toBeInTheDocument();
    });

    test('shows the posts the user liked on the Likes tab', async () => {
      serveProfiles(BOB);
      serveTab('posts', []);
      serveTab<PostDTO>('likes', [
        aPost({
          id: 'liked-1',
          content: 'A liked post',
          author: aUserSummary({ username: 'carol' }),
        }),
      ]);
      await renderProfile();

      await userEvent.click(await screen.findByRole('tab', { name: 'Likes' }));

      expect(await screen.findByText('A liked post')).toBeInTheDocument();
      expect(tab('Likes')).toHaveAttribute('aria-selected', 'true');
    });

    test.each([
      ['Posts', 'No posts yet'],
      ['Replies', 'No replies yet'],
      ['Likes', 'No likes yet'],
    ])('says when the %s tab is empty', async (name, emptyTitle) => {
      serveProfiles(BOB);
      serveTab('posts', []);
      serveTab('replies', []);
      serveTab('likes', []);
      await renderProfile();

      await userEvent.click(await screen.findByRole('tab', { name }));

      expect(await screen.findByRole('heading', { name: emptyTitle })).toBeInTheDocument();
    });
  });

  describe('deleting a post', () => {
    const OWN_PROFILE = aProfile({
      id: ALICE.id,
      username: 'alice',
      displayName: 'Alice Liddell',
      postCount: 3,
    });
    const ownPost = aPost({ id: 'own', author: ALICE, content: 'My own post' });

    function acceptDeletes() {
      server.use(http.delete('/api/posts/:id', () => new HttpResponse(null, { status: 204 })));
    }

    async function confirmDelete(name: string) {
      await userEvent.click(await screen.findByRole('button', { name }));
      await userEvent.click(
        within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }),
      );
    }

    test('takes it off the Posts tab and the post count', async () => {
      acceptDeletes();
      serveProfiles(OWN_PROFILE);
      serveTab('posts', [ownPost], 'alice');
      await renderProfile('/alice');

      await confirmDelete('Delete post');

      expect(await screen.findByRole('heading', { name: 'No posts yet' })).toBeInTheDocument();
      expect(screen.getByText('2 posts')).toBeInTheDocument();
      expect(screen.getByRole('region', { name: 'Posts' })).toHaveFocus();
    });

    test('takes a reply off the Replies tab together with the post it answers', async () => {
      acceptDeletes();
      serveProfiles(OWN_PROFILE);
      serveTab('posts', [], 'alice');
      serveTab(
        'replies',
        [aUserReply({ post: { ...ownPost, parentId: 'parent-1', content: 'My reply' } })],
        'alice',
      );
      await renderProfile('/alice');
      await userEvent.click(await screen.findByRole('tab', { name: 'Replies' }));

      await confirmDelete('Delete reply');

      expect(await screen.findByRole('heading', { name: 'No replies yet' })).toBeInTheDocument();
      expect(screen.queryByText('The parent post')).not.toBeInTheDocument();
      expect(screen.getByText('2 posts')).toBeInTheDocument();
    });

    test("leaves a tombstone above someone's reply, and their post count alone", async () => {
      acceptDeletes();
      serveProfiles(BOB);
      serveTab('posts', []);
      serveTab('replies', [aUserReply({ parent: ownPost })]);
      await renderProfile();
      await userEvent.click(await screen.findByRole('tab', { name: 'Replies' }));

      await confirmDelete('Delete post');

      expect(await screen.findByText('Post deleted')).toBeVisible();
      expect(texts(screen.getByRole('region', { name: 'Replies' }))).toEqual([
        expect.stringContaining('This post was deleted'),
        expect.stringContaining('A reply'),
      ]);
      expect(screen.getByText('3 posts')).toBeInTheDocument();
    });

    test('takes it off the Likes tab', async () => {
      acceptDeletes();
      serveProfiles(BOB);
      serveTab('posts', []);
      serveTab('likes', [ownPost, aPost({ id: 'other', content: 'Another post' })]);
      await renderProfile();
      await userEvent.click(await screen.findByRole('tab', { name: 'Likes' }));

      await confirmDelete('Delete post');

      await waitFor(() =>
        expect(texts(screen.getByRole('region', { name: 'Likes' }))).toEqual([
          expect.stringContaining('Another post'),
        ]),
      );
    });
  });

  describe('private and blocked profiles', () => {
    test('shows the header but hides the content of a private account the viewer does not follow', async () => {
      serveProfiles(aProfile({ isPrivate: true }));
      const posts = serveTab('posts', [aPost()]);
      await renderProfile();

      expect(
        await screen.findByRole('heading', { name: 'These posts are protected' }),
      ).toBeInTheDocument();
      expect(screen.getByText('Builds things.')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Request to follow' })).toBeInTheDocument();
      expect(screen.queryByRole('tablist')).not.toBeInTheDocument();
      expect(posts.count).toBe(0);
    });

    test('shows the counts of a private account without linking to its lists', async () => {
      serveProfiles(aProfile({ isPrivate: true }));
      await renderProfile();

      await screen.findByRole('heading', { name: 'These posts are protected' });
      expect(screen.getByText('Followers')).toBeInTheDocument();
      expect(screen.queryByRole('link', { name: /Followers/ })).not.toBeInTheDocument();
      expect(screen.queryByRole('link', { name: /Following/ })).not.toBeInTheDocument();
    });

    test('shows the content of a private account the viewer follows', async () => {
      serveProfiles(aProfile({ isPrivate: true, relationship: { following: true } }));
      serveTab('posts', [aPost({ content: 'For followers only' })]);
      await renderProfile();

      expect(await screen.findByText('For followers only')).toBeInTheDocument();
    });

    test('hides the content and the follow button of a user the viewer blocks', async () => {
      serveProfiles(aProfile({ relationship: { blocking: true } }));
      await renderProfile();

      expect(await screen.findByRole('heading', { name: 'You blocked @bob' })).toBeInTheDocument();
      expect(screen.queryByRole('tablist')).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /follow/i })).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Unblock' })).toBeInTheDocument();
    });
  });

  describe('loading', () => {
    test.each([
      ['an unknown or hidden user', 404, 'NOT_FOUND'],
      ['a malformed username', 400, 'VALIDATION_ERROR'],
    ] as const)('says the account is unavailable for %s', async (_case, status, code) => {
      server.use(http.get('/api/users/:username', () => apiError(status, code, 'Nope')));
      await renderProfile('/nosuchuser');

      expect(
        await screen.findByRole('heading', { name: 'This account is unavailable' }),
      ).toBeInTheDocument();
    });

    test('offers to try again after any other failure', async () => {
      server.use(
        http.get('/api/users/:username', () => apiError(500, 'INTERNAL_ERROR', 'Broken'), {
          once: true,
        }),
      );
      serveTab('posts', []);
      await renderProfile();
      const tryAgain = await screen.findByRole('button', { name: 'Try again' });
      serveProfiles(BOB);

      await userEvent.click(tryAgain);

      expect(await screen.findByText('Builds things.')).toBeInTheDocument();
    });

    test('loads afresh when moving to another profile', async () => {
      const carol = aProfile({
        id: 'carol-id',
        username: 'carol',
        displayName: 'Carol Danvers',
        bio: 'Flies.',
      });
      serveProfiles(BOB, carol);
      serveTab('posts', []);
      serveTab('posts', [], 'carol');
      const { router } = await renderProfile();
      await screen.findByText('Builds things.');

      await router.navigate('/carol');

      expect(await screen.findByText('Flies.')).toBeInTheDocument();
      expect(screen.queryByText('Builds things.')).not.toBeInTheDocument();
    });
  });

  describe('following', () => {
    function serveFollow(state: FollowResponse['state']) {
      server.use(http.post('/api/users/bob/follow', () => HttpResponse.json({ state })));
    }

    test('follows a public account, adding the viewer to its followers', async () => {
      serveProfiles(BOB);
      serveTab('posts', []);
      serveFollow('following');
      await renderProfile();

      await userEvent.click(await screen.findByRole('button', { name: 'Follow' }));

      expect(await screen.findByRole('button', { name: 'Following' })).toBeInTheDocument();
      expect(screen.getByRole('link', { name: '11 Followers' })).toBeInTheDocument();
    });

    test('requests to follow a private account', async () => {
      serveProfiles(aProfile({ isPrivate: true }));
      serveFollow('requested');
      await renderProfile();

      await userEvent.click(await screen.findByRole('button', { name: 'Request to follow' }));

      expect(await screen.findByRole('button', { name: 'Requested' })).toBeInTheDocument();
      expect(screen.getByText('These posts are protected')).toBeInTheDocument();
    });

    test('hides the content again on unfollowing a private account', async () => {
      serveProfiles(aProfile({ isPrivate: true, relationship: { following: true } }));
      serveTab('posts', [aPost({ content: 'For followers only' })]);
      server.use(
        http.delete('/api/users/bob/follow', () => new HttpResponse(null, { status: 204 })),
      );
      await renderProfile();
      await screen.findByText('For followers only');

      await userEvent.click(screen.getByRole('button', { name: 'Following' }));

      expect(
        await screen.findByRole('heading', { name: 'These posts are protected' }),
      ).toBeInTheDocument();
      expect(screen.queryByText('For followers only')).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Request to follow' })).toBeInTheDocument();
    });

    test('rolls back with a toast when the API refuses an unverified user', async () => {
      serveProfiles(BOB);
      serveTab('posts', []);
      server.use(
        http.post('/api/users/bob/follow', () =>
          apiError(403, 'EMAIL_NOT_VERIFIED', 'Verify your email first'),
        ),
      );
      await renderProfile();

      await userEvent.click(await screen.findByRole('button', { name: 'Follow' }));

      expect(
        await screen.findByText('Verify your email address for full access'),
      ).toBeInTheDocument();
      await waitFor(() =>
        expect(screen.getByRole('button', { name: 'Follow' })).toBeInTheDocument(),
      );
      expect(screen.getByRole('link', { name: '10 Followers' })).toBeInTheDocument();
    });
  });

  describe('blocking', () => {
    /** Answers block (POST) or unblock (DELETE) with `response`, counting the requests. */
    function serveBlock(
      method: 'post' | 'delete',
      response = () => new HttpResponse(null, { status: 204 }),
    ) {
      const calls = { count: 0 };
      server.use(
        http[method]('/api/users/bob/block', () => {
          calls.count += 1;
          return response();
        }),
      );
      return calls;
    }

    async function confirmBlock() {
      await userEvent.click(await screen.findByRole('button', { name: 'Block @bob' }));
      const dialog = screen.getByRole('dialog', { name: 'Block @bob?' });
      await userEvent.click(within(dialog).getByRole('button', { name: 'Block' }));
    }

    test('blocks after confirming, dropping the follows between the two', async () => {
      serveProfiles(aProfile({ relationship: { following: true, followedBy: true } }));
      serveTab('posts', [aPost({ content: 'A post by Bob' })]);
      const block = serveBlock('post');
      await renderProfile();
      await screen.findByText('A post by Bob');

      await confirmBlock();

      expect(await screen.findByRole('heading', { name: 'You blocked @bob' })).toBeInTheDocument();
      expect(block.count).toBe(1);
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(screen.queryByRole('tablist')).not.toBeInTheDocument();
      expect(screen.queryByText('A post by Bob')).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /follow/i })).not.toBeInTheDocument();
      expect(screen.queryByText('Follows you')).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Unblock' })).toBeInTheDocument();
      expect(screen.getByText('Followers').parentElement).toHaveTextContent('9 Followers');
      expect(screen.getByText('Following').parentElement).toHaveTextContent('4 Following');
      expect(screen.queryByRole('link', { name: /Follow/ })).not.toBeInTheDocument();
    });

    test('blocks nobody when the confirmation is cancelled', async () => {
      serveProfiles(BOB);
      serveTab('posts', []);
      const block = serveBlock('post');
      await renderProfile();

      await userEvent.click(await screen.findByRole('button', { name: 'Block @bob' }));
      await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(block.count).toBe(0);
      expect(screen.getByRole('button', { name: 'Follow' })).toBeInTheDocument();
    });

    test('keeps the profile as it was and shows a toast when blocking fails', async () => {
      serveProfiles(aProfile({ relationship: { following: true } }));
      serveTab('posts', [aPost({ content: 'A post by Bob' })]);
      serveBlock('post', () => apiError(500, 'INTERNAL_ERROR', 'Server broke'));
      await renderProfile();
      await screen.findByText('A post by Bob');

      await confirmBlock();

      expect(await screen.findByText('Server broke')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Following' })).toBeInTheDocument();
      expect(screen.getByText('A post by Bob')).toBeInTheDocument();
      expect(screen.getByRole('link', { name: '10 Followers' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Block @bob' })).toBeEnabled();
    });

    test('unblocks a public account, showing its posts again without restoring a follow', async () => {
      serveProfiles(aProfile({ relationship: { blocking: true } }));
      const posts = serveTab('posts', [aPost({ content: 'Back again' })]);
      const unblock = serveBlock('delete');
      await renderProfile();

      await userEvent.click(await screen.findByRole('button', { name: 'Unblock' }));

      expect(await screen.findByText('Back again')).toBeInTheDocument();
      expect(unblock.count).toBe(1);
      expect(posts.count).toBe(1);
      expect(screen.getByRole('button', { name: 'Follow' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Block @bob' })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Unblock' })).not.toBeInTheDocument();
    });

    test('unblocks a private account, which stays protected', async () => {
      serveProfiles(aProfile({ isPrivate: true, relationship: { blocking: true } }));
      serveBlock('delete');
      await renderProfile();

      await userEvent.click(await screen.findByRole('button', { name: 'Unblock' }));

      expect(
        await screen.findByRole('heading', { name: 'These posts are protected' }),
      ).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Request to follow' })).toBeInTheDocument();
    });

    test('stays blocked and shows a toast when unblocking fails', async () => {
      serveProfiles(aProfile({ relationship: { blocking: true } }));
      const posts = serveTab('posts', []);
      serveBlock('delete', () => apiError(500, 'INTERNAL_ERROR', 'Server broke'));
      await renderProfile();

      await userEvent.click(await screen.findByRole('button', { name: 'Unblock' }));

      expect(await screen.findByText('Server broke')).toBeInTheDocument();
      expect(screen.getByRole('heading', { name: 'You blocked @bob' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Unblock' })).toBeEnabled();
      expect(posts.count).toBe(0);
    });
  });
});
