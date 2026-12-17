import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router';
import { describe, expect, test, vi } from 'vitest';
import type { LikeResponse, PostDTO, UpdatePostRequest } from '@odin/shared';
import { Providers } from '@/app/Providers';
import { setSession } from '@/shared/api';
import {
  aCurrentUser,
  anAuthResponse,
  aPost,
  aPostImage,
  aTombstone,
  aUserSummary,
} from '@/test/fixtures';
import { apiError, server } from '@/test/server';
import { serverConnect, serverPush, subscribedPostIds } from '@/test/fakeSocket';
import { PostCard } from './PostCard';
import type { PostCardProps } from './PostCard';

const MINUTE_MS = 60_000;

function minutesAgo(minutes: number): string {
  return new Date(Date.now() - minutes * MINUTE_MS).toISOString();
}

function renderCard(
  post: PostDTO,
  { isFocused = false, onDeleted }: Omit<PostCardProps, 'post'> = {},
) {
  setSession(anAuthResponse());
  render(
    <Providers>
      <MemoryRouter>
        <PostCard post={post} isFocused={isFocused} onDeleted={onDeleted} />
      </MemoryRouter>
    </Providers>,
  );
  return screen.getByRole('article');
}

describe('PostCard', () => {
  test('names the post by its author and links the author to their profile', () => {
    const card = renderCard(aPost({ author: aUserSummary({ username: 'bob' }) }));

    expect(card).toHaveAccessibleName('Bob Builder');
    expect(within(card).getByRole('link', { name: 'Bob Builder @bob' })).toHaveAttribute(
      'href',
      '/bob',
    );
  });

  test('gives the avatar link no extra tab stop', () => {
    const card = renderCard(aPost());

    const avatarLink = card.querySelector('a[aria-hidden="true"]');
    expect(avatarLink).toHaveAttribute('href', '/bob');
    expect(avatarLink).toHaveAttribute('tabindex', '-1');
  });

  test('marks a private author', () => {
    const card = renderCard(aPost({ author: aUserSummary({ isPrivate: true }) }));

    expect(within(card).getByRole('img', { name: 'Private account' })).toBeInTheDocument();
  });

  test('links the timestamp to the thread view', () => {
    const createdAt = minutesAgo(5);
    const card = renderCard(aPost({ id: 'p1', createdAt }));

    const link = within(card).getByRole('link', { name: '5m' });
    expect(link).toHaveAttribute('href', '/post/p1');
    const time = within(link).getByText('5m');
    expect(time.tagName).toBe('TIME');
    expect(time).toHaveAttribute('dateTime', createdAt);
    expect(time).toHaveAttribute('title', expect.stringMatching(/\d{4}/));
  });

  test('shows when an edited post was edited', () => {
    const card = renderCard(aPost({ createdAt: minutesAgo(90), editedAt: minutesAgo(3) }));

    expect(card).toHaveTextContent('edited · 3m');
  });

  test('has no edited marker for an unedited post', () => {
    const card = renderCard(aPost({ editedAt: null }));

    expect(card).not.toHaveTextContent('edited');
  });

  test('renders content as plain text and keeps its line breaks', () => {
    const content = '<b>not bold</b>\nsecond line';
    const card = renderCard(aPost({ content }));

    expect(card.querySelector('b')).toBeNull();
    expect(within(card).getByText(/not bold/).textContent).toBe(content);
  });

  test('links URLs in the content safely', () => {
    const card = renderCard(aPost({ content: 'read https://example.com/a now' }));

    const link = within(card).getByRole('link', { name: 'https://example.com/a' });
    expect(link).toHaveAttribute('href', 'https://example.com/a');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer nofollow');
  });

  test('links the reply count to the thread and shows the like count on the like button', () => {
    const card = renderCard(aPost({ id: 'p1', replyCount: 3, likeCount: 1 }));

    expect(within(card).getByRole('link', { name: '3 replies' })).toHaveAttribute(
      'href',
      '/post/p1',
    );
    expect(
      within(card).getByRole('button', { name: 'Like, 1 like', pressed: false }),
    ).toBeInTheDocument();
  });

  test('uses the singular and plural forms of each count', () => {
    const card = renderCard(aPost({ replyCount: 1, likeCount: 0 }));

    expect(within(card).getByRole('link', { name: '1 reply' })).toBeInTheDocument();
    expect(within(card).getByRole('button', { name: 'Like, 0 likes' })).toBeInTheDocument();
  });

  test("marks the like button as pressed when the like is the viewer's own", () => {
    const card = renderCard(aPost({ likeCount: 2, likedByMe: true }));

    expect(
      within(card).getByRole('button', { name: 'Like, 2 likes', pressed: true }),
    ).toBeInTheDocument();
  });

  describe('liking', () => {
    test('likes the post at once', async () => {
      server.use(
        http.post('/api/posts/p1/like', () =>
          HttpResponse.json<LikeResponse>({ likeCount: 3, likedByMe: true }),
        ),
      );
      const card = renderCard(aPost({ id: 'p1', likeCount: 2 }));

      await userEvent.click(within(card).getByRole('button', { name: 'Like, 2 likes' }));

      expect(
        within(card).getByRole('button', { name: 'Like, 3 likes', pressed: true }),
      ).toBeInTheDocument();
    });

    test('unlikes a post the viewer liked', async () => {
      server.use(
        http.delete('/api/posts/p1/like', () =>
          HttpResponse.json<LikeResponse>({ likeCount: 0, likedByMe: false }),
        ),
      );
      const card = renderCard(aPost({ id: 'p1', likeCount: 1, likedByMe: true }));

      await userEvent.click(within(card).getByRole('button', { name: 'Like, 1 like' }));

      expect(
        within(card).getByRole('button', { name: 'Like, 0 likes', pressed: false }),
      ).toBeInTheDocument();
    });

    test('rolls back and shows a toast when the like fails', async () => {
      server.use(
        http.post('/api/posts/p1/like', () =>
          apiError(403, 'EMAIL_NOT_VERIFIED', 'Verify your email first'),
        ),
      );
      const card = renderCard(aPost({ id: 'p1', likeCount: 2 }));

      await userEvent.click(within(card).getByRole('button', { name: 'Like, 2 likes' }));

      expect(await screen.findByText('Verify your email address for full access')).toBeVisible();
      expect(
        within(card).getByRole('button', { name: 'Like, 2 likes', pressed: false }),
      ).toBeInTheDocument();
    });
  });

  describe('editing', () => {
    /** One of the viewer's own posts: the signed-in user is Alice. */
    const ownPost = (overrides: Partial<PostDTO> = {}) =>
      aPost({ id: 'p1', author: aCurrentUser(), content: 'Before', ...overrides });

    /** Saves whatever is sent, answering as the API does: the counts may have moved. */
    function acceptEdits(overrides: Partial<PostDTO> = {}) {
      server.use(
        http.patch<never, UpdatePostRequest>('/api/posts/p1', async ({ request }) => {
          const { content } = await request.json();
          const editedAt = new Date().toISOString();
          return HttpResponse.json(ownPost({ content, editedAt, ...overrides }));
        }),
      );
    }

    async function editTo(card: HTMLElement, text: string) {
      await userEvent.click(within(card).getByRole('button', { name: 'Edit post' }));
      const textBox = within(card).getByRole('textbox', { name: 'Post text' });
      await userEvent.clear(textBox);
      await userEvent.type(textBox, text);
    }

    test("offers to edit only the viewer's own posts", () => {
      expect(
        within(renderCard(aPost())).queryByRole('button', { name: /edit/i }),
      ).not.toBeInTheDocument();
      cleanup();
      expect(
        within(renderCard(ownPost())).getByRole('button', { name: 'Edit post' }),
      ).toBeInTheDocument();
    });

    test('offers to edit a reply', () => {
      const card = renderCard(ownPost({ parentId: 'p0' }));

      expect(within(card).getByRole('button', { name: 'Edit reply' })).toBeInTheDocument();
    });

    test('has nothing to edit on a tombstone', () => {
      const card = renderCard(aTombstone({ author: aCurrentUser() }));

      expect(within(card).queryByRole('button')).not.toBeInTheDocument();
    });

    test('shows the saved text with the edited marker', async () => {
      acceptEdits();
      const card = renderCard(ownPost());

      await editTo(card, 'After');
      await userEvent.click(within(card).getByRole('button', { name: 'Save' }));

      expect(await within(card).findByText('After')).toBeInTheDocument();
      expect(within(card).queryByRole('textbox')).not.toBeInTheDocument();
      expect(card).toHaveTextContent('edited · now');
      expect(within(card).getByRole('button', { name: 'Edit post' })).toHaveFocus();
    });

    test('starts a second edit from the saved text', async () => {
      acceptEdits();
      const card = renderCard(ownPost());

      await editTo(card, 'After');
      await userEvent.click(within(card).getByRole('button', { name: 'Save' }));
      await userEvent.click(await within(card).findByRole('button', { name: 'Edit post' }));

      expect(within(card).getByRole('textbox', { name: 'Post text' })).toHaveValue('After');
    });

    test('puts the text back on Cancel and forgets the draft', async () => {
      const card = renderCard(ownPost());

      await editTo(card, 'Never mind');
      await userEvent.click(within(card).getByRole('button', { name: 'Cancel' }));

      expect(within(card).getByText('Before')).toBeInTheDocument();
      expect(card).not.toHaveTextContent('edited');
      const editButton = within(card).getByRole('button', { name: 'Edit post' });
      expect(editButton).toHaveFocus();
      await userEvent.click(editButton);
      expect(within(card).getByRole('textbox', { name: 'Post text' })).toHaveValue('Before');
    });

    test('keeps the reply count and a like made before the edit', async () => {
      server.use(
        http.post('/api/posts/p1/like', () =>
          HttpResponse.json<LikeResponse>({ likeCount: 1, likedByMe: true }),
        ),
      );
      acceptEdits({ replyCount: 0 });
      const card = renderCard(ownPost({ replyCount: 2 }));

      await userEvent.click(within(card).getByRole('button', { name: 'Like, 0 likes' }));
      await editTo(card, 'After');
      await userEvent.click(within(card).getByRole('button', { name: 'Save' }));

      expect(await within(card).findByText('After')).toBeInTheDocument();
      expect(within(card).getByRole('link', { name: '2 replies' })).toBeInTheDocument();
      expect(
        within(card).getByRole('button', { name: 'Like, 1 like', pressed: true }),
      ).toBeInTheDocument();
    });

    test('shows the images in the editor instead of the grid, then the saved ones', async () => {
      const [first, second] = [
        aPostImage({ id: 'i1', url: '/1.webp' }),
        aPostImage({ id: 'i2', url: '/2.webp', alt: 'A second fox' }),
      ];
      acceptEdits({ images: [second] });
      const card = renderCard(ownPost({ images: [first, second] }));

      await userEvent.click(within(card).getByRole('button', { name: 'Edit post' }));
      expect(within(card).queryByRole('group', { name: '2 images' })).not.toBeInTheDocument();
      await userEvent.click(within(card).getByRole('button', { name: 'Remove image 1' }));
      await userEvent.click(within(card).getByRole('button', { name: 'Save' }));

      const grid = await within(card).findByRole('group', { name: '1 image' });
      expect(within(grid).getByRole('img', { name: 'A second fox' })).toBeInTheDocument();
    });

    test('brings the removed images back on Cancel', async () => {
      const card = renderCard(ownPost({ images: [aPostImage()] }));

      await userEvent.click(within(card).getByRole('button', { name: 'Edit post' }));
      await userEvent.click(within(card).getByRole('button', { name: 'Remove image 1' }));
      await userEvent.click(within(card).getByRole('button', { name: 'Cancel' }));

      expect(within(card).getByRole('group', { name: '1 image' })).toBeInTheDocument();
    });

    test('does not take the focus when a card first appears', () => {
      renderCard(ownPost());

      expect(document.body).toHaveFocus();
    });
  });

  describe('deleting', () => {
    /** One of the viewer's own posts: the signed-in user is Alice. */
    const ownPost = (overrides: Partial<PostDTO> = {}) =>
      aPost({ id: 'p1', author: aCurrentUser(), content: 'Regrettable', ...overrides });

    /** Answers `DELETE /posts/p1` with `respond`, counting the requests. */
    function serveDelete(respond: () => Response | Promise<Response>) {
      const calls = { count: 0 };
      server.use(
        http.delete('/api/posts/p1', () => {
          calls.count += 1;
          return respond();
        }),
      );
      return calls;
    }

    const noContent = () => new HttpResponse(null, { status: 204 });

    async function confirmDelete(name = 'Delete post') {
      await userEvent.click(screen.getByRole('button', { name }));
      const dialog = screen.getByRole('dialog', { name: `${name}?` });
      await userEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));
    }

    test("offers to delete only the viewer's own posts", () => {
      renderCard(aPost());
      expect(screen.queryByRole('button', { name: /delete/i })).not.toBeInTheDocument();
      cleanup();
      renderCard(ownPost());
      expect(screen.getByRole('button', { name: 'Delete post' })).toBeInTheDocument();
    });

    test('is not offered while the post is being edited', async () => {
      const card = renderCard(ownPost());

      await userEvent.click(within(card).getByRole('button', { name: 'Edit post' }));

      expect(within(card).queryByRole('button', { name: 'Delete post' })).not.toBeInTheDocument();
    });

    test('turns the card into a focused tombstone once confirmed', async () => {
      const calls = serveDelete(noContent);
      renderCard(ownPost({ images: [aPostImage()] }));

      await confirmDelete();

      expect(await screen.findByText('Post deleted')).toBeVisible();
      const tombstone = screen.getByRole('article', { name: 'Deleted post' });
      expect(tombstone).toHaveFocus();
      expect(tombstone).not.toHaveTextContent('Regrettable');
      expect(calls.count).toBe(1);
    });

    test('tells a list that shows it, with the post', async () => {
      serveDelete(noContent);
      const onDeleted = vi.fn();
      renderCard(ownPost({ replyCount: 2 }), { onDeleted });

      await confirmDelete();

      await waitFor(() => expect(onDeleted).toHaveBeenCalledOnce());
      expect(onDeleted).toHaveBeenCalledWith(expect.objectContaining({ id: 'p1', replyCount: 2 }));
    });

    test('speaks of a reply when it deletes one', async () => {
      serveDelete(noContent);
      renderCard(ownPost({ parentId: 'p0' }));

      await confirmDelete('Delete reply');

      expect(await screen.findByText('Reply deleted')).toBeVisible();
    });

    test('deletes nothing when the confirmation is cancelled', async () => {
      const calls = serveDelete(noContent);
      const card = renderCard(ownPost());

      await userEvent.click(within(card).getByRole('button', { name: 'Delete post' }));
      await userEvent.click(
        within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }),
      );

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(within(card).getByText('Regrettable')).toBeInTheDocument();
      expect(calls.count).toBe(0);
    });

    test('treats a post that is already gone as deleted', async () => {
      serveDelete(() => apiError(404, 'NOT_FOUND', 'Post not found'));
      renderCard(ownPost());

      await confirmDelete();

      expect(await screen.findByRole('article', { name: 'Deleted post' })).toBeInTheDocument();
      expect(screen.queryByText('Post not found')).not.toBeInTheDocument();
    });

    test('keeps the post and shows a toast when deleting fails', async () => {
      serveDelete(() => apiError(500, 'INTERNAL_ERROR', 'Something went wrong'));
      const onDeleted = vi.fn();
      const card = renderCard(ownPost(), { onDeleted });

      await confirmDelete();

      expect(await screen.findByText('Something went wrong')).toBeVisible();
      expect(within(card).getByText('Regrettable')).toBeInTheDocument();
      expect(onDeleted).not.toHaveBeenCalled();
      expect(within(card).getByRole('button', { name: 'Delete post' })).toHaveAttribute(
        'aria-disabled',
        'false',
      );
    });

    test('waits for its own answer when the push about the delete comes first', async () => {
      let release = () => {};
      const released = new Promise<void>((resolve) => {
        release = resolve;
      });
      serveDelete(async () => {
        await released;
        return noContent();
      });
      const onDeleted = vi.fn();
      const post = ownPost();
      renderCard(post, { onDeleted });
      serverConnect();
      await confirmDelete();

      serverPush('post:deleted', { postId: post.id });
      expect(screen.queryByRole('article', { name: 'Deleted post' })).not.toBeInTheDocument();
      release();

      expect(await screen.findByText('Post deleted')).toBeVisible();
      expect(onDeleted).toHaveBeenCalledTimes(1);
    });

    test('counts as deleted when the push came but the answer was lost', async () => {
      const post = ownPost();
      serveDelete(() => {
        serverPush('post:deleted', { postId: post.id });
        return apiError(500, 'INTERNAL_ERROR', 'Something went wrong');
      });
      renderCard(post);
      serverConnect();

      await confirmDelete();

      expect(await screen.findByText('Post deleted')).toBeVisible();
      expect(screen.queryByText('Something went wrong')).not.toBeInTheDocument();
    });

    test('does not ask again while the delete is in flight', async () => {
      let release = () => {};
      const released = new Promise<void>((resolve) => {
        release = resolve;
      });
      const calls = serveDelete(async () => {
        await released;
        return noContent();
      });
      renderCard(ownPost());
      await confirmDelete();

      const button = screen.getByRole('button', { name: 'Delete post' });
      expect(button).toHaveAttribute('aria-disabled', 'true');
      await userEvent.click(button);
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      release();

      expect(await screen.findByText('Post deleted')).toBeVisible();
      expect(calls.count).toBe(1);
    });
  });

  describe('deleted elsewhere', () => {
    const tombstone = () => screen.queryByRole('article', { name: 'Deleted post' });

    test('turns into a tombstone in place, without a toast, the focus or telling the list', () => {
      const onDeleted = vi.fn();
      renderCard(aPost({ id: 'p1' }), { onDeleted });
      serverConnect();

      serverPush('post:deleted', { postId: 'p1' });

      expect(tombstone()).toHaveTextContent('This post was deleted');
      expect(document.body).toHaveFocus();
      expect(onDeleted).not.toHaveBeenCalled();
      expect(screen.queryByText('Post deleted')).not.toBeInTheDocument();
    });

    test('ignores a delete of another post', () => {
      renderCard(aPost({ id: 'p1' }));
      serverConnect();

      serverPush('post:deleted', { postId: 'p2' });

      expect(tombstone()).not.toBeInTheDocument();
    });

    test('keeps the focus in the card when it was there', () => {
      const card = renderCard(aPost({ id: 'p1' }));
      serverConnect();
      act(() => within(card).getByRole('button', { name: /^Like/ }).focus());

      serverPush('post:deleted', { postId: 'p1' });

      expect(tombstone()).toHaveFocus();
    });

    test('links to the thread only when the post had replies', () => {
      renderCard(aPost({ id: 'p1', replyCount: 2 }));
      serverConnect();
      serverPush('post:deleted', { postId: 'p1' });
      expect(screen.getByRole('link', { name: 'View thread' })).toBeInTheDocument();
      cleanup();

      renderCard(aPost({ id: 'p1', replyCount: 0 }));
      serverConnect();
      serverPush('post:deleted', { postId: 'p1' });
      expect(tombstone()).toBeInTheDocument();
      expect(screen.queryByRole('link', { name: 'View thread' })).not.toBeInTheDocument();
    });

    test('stops following the post', async () => {
      renderCard(aPost({ id: 'p1' }));
      serverConnect();
      await waitFor(() => expect(subscribedPostIds()).toEqual(['p1']));

      serverPush('post:deleted', { postId: 'p1' });

      await waitFor(() => expect(subscribedPostIds()).toEqual([]));
    });
  });

  describe('when focused in a thread', () => {
    test('marks itself as the current post', () => {
      const card = renderCard(aPost(), { isFocused: true });

      expect(card).toHaveAttribute('aria-current', 'page');
    });

    test('shows the full time instead of a link to itself', () => {
      const createdAt = minutesAgo(5);
      const card = renderCard(aPost({ id: 'p1', createdAt }), { isFocused: true });

      expect(within(card).queryByRole('link', { name: '5m' })).not.toBeInTheDocument();
      const time = card.querySelector(`time[datetime="${createdAt}"]`);
      expect(time).toHaveTextContent(/\d{4}/);
    });

    test('shows the reply count without a link, since its replies are below it', () => {
      const card = renderCard(aPost({ replyCount: 3 }), { isFocused: true });

      expect(within(card).queryByRole('link', { name: /repl(y|ies)/ })).not.toBeInTheDocument();
      expect(within(card).getByText('3 replies')).toBeInTheDocument();
    });

    test('is not marked as current when it is not focused', () => {
      const card = renderCard(aPost());

      expect(card).not.toHaveAttribute('aria-current');
    });
  });

  describe('images', () => {
    test('shows the images below the text', () => {
      const card = renderCard(aPost({ content: 'Look', images: [aPostImage()] }));

      expect(within(card).getByText('Look')).toBeInTheDocument();
      expect(within(card).getByAltText('A red fox in the snow')).toBeInTheDocument();
    });

    test('shows only the images of a post without text', () => {
      const card = renderCard(aPost({ content: '', images: [aPostImage()] }));

      expect(within(card).getByRole('group', { name: '1 image' })).toBeInTheDocument();
      expect(card.querySelector('p')).toBeNull();
    });

    test('shows no image area for a post without images', () => {
      const card = renderCard(aPost());

      expect(within(card).queryByRole('group')).toBeNull();
    });
  });

  describe('a deleted post', () => {
    test('shows a tombstone without the author or the counts', () => {
      const card = renderCard(aTombstone({ author: aUserSummary({ username: 'bob' }) }));

      expect(card).toHaveAccessibleName('Deleted post');
      expect(card).toHaveTextContent('This post was deleted');
      expect(within(card).queryByRole('link', { name: /Bob Builder/ })).not.toBeInTheDocument();
      expect(card).not.toHaveTextContent(/repl(y|ies)|likes?/);
      expect(within(card).queryByRole('button')).not.toBeInTheDocument();
    });

    test('links to its thread, where its replies are', () => {
      const card = renderCard(aTombstone({ id: 'd1' }));

      expect(within(card).getByRole('link', { name: 'View thread' })).toHaveAttribute(
        'href',
        '/post/d1',
      );
    });

    test('has no link to itself when focused', () => {
      const card = renderCard(aTombstone(), { isFocused: true });

      expect(within(card).queryByRole('link')).not.toBeInTheDocument();
      expect(card).toHaveAttribute('aria-current', 'page');
    });
  });
});
