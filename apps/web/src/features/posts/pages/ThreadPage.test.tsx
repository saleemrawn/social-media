import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, test, vi } from 'vitest';
import type {
  CreatePostRequest,
  Paginated,
  PostDTO,
  ThreadPost,
  ThreadResponse,
} from '@odin/shared';
import { aCurrentUser, anUnavailablePost, aPost, aTombstone } from '@/test/fixtures';
import { serverConnect, serverPush } from '@/test/fakeSocket';
import { renderRoute } from '@/test/renderRoute';
import { apiError, server } from '@/test/server';

const MINUTE_MS = 60_000;

/** A post `minutes` old, so its time link is unique ("5m") and clickable by name. */
function aPostAged(minutes: number, overrides: Partial<PostDTO>): PostDTO {
  return aPost({
    createdAt: new Date(Date.now() - minutes * MINUTE_MS).toISOString(),
    ...overrides,
  });
}

const ROOT = aPostAged(50, { id: 'p1', content: 'Root post' });
const FOCUSED = aPostAged(40, { id: 'p2', content: 'Focused post', parentId: 'p1' });
const REPLY = aPostAged(5, { id: 'p3', content: 'First reply', parentId: 'p2' });
const SECOND_REPLY = aPostAged(4, { id: 'p4', content: 'Second reply', parentId: 'p2' });

const page = (items: ThreadPost[], nextCursor: string | null = null): Paginated<ThreadPost> => ({
  items,
  nextCursor,
});

/** Answers `GET /posts/:id` from `threads` (404 for anything else). */
function serveThreads(threads: Record<string, ThreadResponse>) {
  server.use(
    http.get('/api/posts/:id', ({ params }) => {
      const thread = threads[String(params.id)];
      return thread ? HttpResponse.json(thread) : apiError(404, 'NOT_FOUND', 'Post not found');
    }),
  );
}

/** Answers `GET /posts/:id/replies` with `pages[id][cursor ?? '']`, failing for anything else. */
function serveReplies(pages: Record<string, Record<string, Paginated<ThreadPost>>>) {
  server.use(
    http.get('/api/posts/:id/replies', ({ params, request }) => {
      const cursor = new URL(request.url).searchParams.get('cursor') ?? '';
      const reply = pages[String(params.id)]?.[cursor];
      return reply ? HttpResponse.json(reply) : apiError(500, 'INTERNAL_ERROR', 'No such page');
    }),
  );
}

async function renderThread(path = '/post/p2') {
  const result = renderRoute(path, { signedInAs: aCurrentUser() });
  await screen.findByRole('heading', { level: 1, name: 'Post' });
  return result;
}

const earlier = () => screen.getByRole('list', { name: 'Earlier in this thread' });
const replies = () => screen.getByRole('region', { name: 'Replies' });
/** The replies region appears once the thread has loaded. */
const findReplies = () => screen.findByRole('region', { name: 'Replies' });
const focused = () =>
  screen.getAllByRole('article').find((article) => article.getAttribute('aria-current') === 'page');
const texts = (container: HTMLElement) =>
  within(container)
    .queryAllByRole('article')
    .map((article) => article.textContent);

describe('ThreadPage', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  test('shows the ancestors root first, then the focused post, then its replies', async () => {
    serveThreads({ p2: { post: FOCUSED, ancestors: [ROOT] } });
    serveReplies({ p2: { '': page([REPLY, SECOND_REPLY]) } });
    await renderThread();

    expect(await screen.findByText('Focused post')).toBeInTheDocument();
    expect(texts(earlier())).toEqual([expect.stringContaining('Root post')]);
    expect(focused()).toHaveTextContent('Focused post');
    await waitFor(() =>
      expect(texts(replies())).toEqual([
        expect.stringContaining('First reply'),
        expect.stringContaining('Second reply'),
      ]),
    );
  });

  test('shows deleted and hidden posts as a tombstone and a placeholder', async () => {
    serveThreads({
      p2: {
        post: FOCUSED,
        ancestors: [anUnavailablePost({ id: 'u0' }), aTombstone({ id: 'p1' })],
      },
    });
    serveReplies({
      p2: { '': page([aTombstone({ id: 'd3' }), anUnavailablePost({ id: 'u3' }), REPLY]) },
    });
    await renderThread();

    await screen.findByText('Focused post');
    expect(texts(earlier())).toEqual([
      'This post is unavailable',
      expect.stringContaining('This post was deleted'),
    ]);
    await within(replies()).findByText('First reply');
    expect(texts(replies())).toEqual([
      expect.stringContaining('This post was deleted'),
      'This post is unavailable',
      expect.stringContaining('First reply'),
    ]);
    expect(within(replies()).getByRole('link', { name: 'View thread' })).toHaveAttribute(
      'href',
      '/post/d3',
    );
  });

  test('has no earlier posts for a top-level post', async () => {
    serveThreads({ p1: { post: ROOT, ancestors: [] } });
    serveReplies({ p1: { '': page([]) } });
    await renderThread('/post/p1');

    await screen.findByText('Root post');
    expect(screen.queryByRole('list', { name: 'Earlier in this thread' })).not.toBeInTheDocument();
  });

  test('says when a post has no replies yet', async () => {
    serveThreads({ p2: { post: FOCUSED, ancestors: [ROOT] } });
    serveReplies({ p2: { '': page([]) } });
    await renderThread();

    expect(
      await within(await findReplies()).findByRole('heading', { name: 'No replies yet' }),
    ).toBeInTheDocument();
  });

  test('shows a deleted focused post as a tombstone with its replies', async () => {
    serveThreads({ d2: { post: aTombstone({ id: 'd2' }), ancestors: [] } });
    serveReplies({ d2: { '': page([REPLY]) } });
    await renderThread('/post/d2');

    expect(await screen.findByRole('article', { name: 'Deleted post' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(await within(replies()).findByText('First reply')).toBeInTheDocument();
  });

  test('scrolls the focused post into view below its ancestors', async () => {
    const scrollIntoView = vi.spyOn(Element.prototype, 'scrollIntoView');
    serveThreads({ p2: { post: FOCUSED, ancestors: [ROOT] } });
    serveReplies({ p2: { '': page([]) } });
    await renderThread();

    await screen.findByText('Focused post');
    // The scroll runs in an effect after the render that shows the post.
    await waitFor(() => expect(scrollIntoView).toHaveBeenCalledOnce());
    expect(scrollIntoView.mock.contexts[0]).toContainElement(focused() ?? null);
  });

  test('does not scroll for a top-level post', async () => {
    const scrollIntoView = vi.spyOn(Element.prototype, 'scrollIntoView');
    serveThreads({ p1: { post: ROOT, ancestors: [] } });
    serveReplies({ p1: { '': page([]) } });
    await renderThread('/post/p1');

    await screen.findByText('Root post');
    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  test('loads more replies when View more is clicked', async () => {
    serveThreads({ p2: { post: FOCUSED, ancestors: [] } });
    serveReplies({ p2: { '': page([REPLY], 'next'), next: page([SECOND_REPLY]) } });
    await renderThread();
    await within(await findReplies()).findByText('First reply');

    await userEvent.click(within(replies()).getByRole('button', { name: 'View more' }));

    expect(await within(replies()).findByText('Second reply')).toBeInTheDocument();
  });

  test('offers a retry when a later page of replies fails', async () => {
    serveThreads({ p2: { post: FOCUSED, ancestors: [] } });
    serveReplies({ p2: { '': page([REPLY], 'broken') } });
    await renderThread();
    await within(await findReplies()).findByText('First reply');

    await userEvent.click(within(replies()).getByRole('button', { name: 'View more' }));
    await within(replies()).findByText("Couldn't load more replies.");
    serveReplies({ p2: { '': page([REPLY], 'broken'), broken: page([SECOND_REPLY]) } });
    await userEvent.click(within(replies()).getByRole('button', { name: 'Try again' }));

    expect(await within(replies()).findByText('Second reply')).toBeInTheDocument();
  });

  test.each([
    ['a missing post', 'p9', () => apiError(404, 'NOT_FOUND', 'Post not found')],
    ['a malformed id', 'nope', () => apiError(400, 'VALIDATION_ERROR', 'Invalid post id')],
  ])('explains %s', async (_label, id, respond) => {
    server.use(http.get(`/api/posts/${id}`, respond));
    server.use(http.get(`/api/posts/${id}/replies`, respond));
    await renderThread(`/post/${id}`);

    expect(await screen.findByRole('heading', { name: 'Post not found' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Replies' })).not.toBeInTheDocument();
  });

  test('offers a retry when the post fails to load', async () => {
    serveThreads({ p2: { post: FOCUSED, ancestors: [] } });
    serveReplies({ p2: { '': page([]) } });
    // Added last, so it answers first: only the first request fails.
    server.use(
      http.get('/api/posts/p2', () => apiError(500, 'INTERNAL_ERROR', 'Boom'), { once: true }),
    );
    await renderThread();

    expect(await screen.findByText("Couldn't load this post.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByText('Focused post')).toBeInTheDocument();
    expect(screen.queryByText("Couldn't load this post.")).not.toBeInTheDocument();
  });

  test('shows a spinner while the post loads', async () => {
    let release = () => {};
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.get('/api/posts/p2', async () => {
        await released;
        return HttpResponse.json({ post: FOCUSED, ancestors: [] });
      }),
    );
    serveReplies({ p2: { '': page([]) } });
    await renderThread();

    expect(screen.getByRole('status')).toHaveTextContent('Loading post');
    release();
    expect(await screen.findByText('Focused post')).toBeInTheDocument();
  });

  test('focuses a reply when its time is clicked, then goes back to the previous post', async () => {
    serveThreads({
      p2: { post: FOCUSED, ancestors: [ROOT] },
      p3: { post: REPLY, ancestors: [ROOT, FOCUSED] },
    });
    serveReplies({ p2: { '': page([REPLY]) }, p3: { '': page([SECOND_REPLY]) } });
    const { router } = await renderThread();
    await within(await findReplies()).findByText('First reply');

    await userEvent.click(within(replies()).getByRole('link', { name: '5m' }));

    await waitFor(() => expect(focused()).toHaveTextContent('First reply'));
    expect(router.state.location.pathname).toBe('/post/p3');
    expect(await within(replies()).findByText('Second reply')).toBeInTheDocument();
    expect(within(replies()).queryByText('First reply')).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Back' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/post/p2'));
    await waitFor(() => expect(focused()).toHaveTextContent('Focused post'));
  });

  describe('reply box', () => {
    const replyBox = () =>
      screen.findByRole('textbox', { name: `Reply to @${FOCUSED.author.username}` });

    /** Answers `POST /posts` with `reply`, keeping the request body. */
    function serveReply(reply: PostDTO) {
      const sent: { body?: CreatePostRequest } = {};
      server.use(
        http.post('/api/posts', async ({ request }) => {
          sent.body = (await request.json()) as CreatePostRequest;
          return HttpResponse.json(reply, { status: 201 });
        }),
      );
      return sent;
    }

    async function reply(text: string) {
      await userEvent.click(await replyBox());
      await userEvent.paste(text);
      await userEvent.click(screen.getByRole('button', { name: 'Reply' }));
    }

    test('sits between the focused post and its replies', async () => {
      serveThreads({ p2: { post: FOCUSED, ancestors: [] } });
      serveReplies({ p2: { '': page([]) } });
      await renderThread();

      const box = await replyBox();
      const form = screen.getByRole('form', { name: 'Reply' });
      expect(focused()?.compareDocumentPosition(box)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
      expect(form.compareDocumentPosition(await findReplies())).toBe(
        Node.DOCUMENT_POSITION_FOLLOWING,
      );
    });

    test('puts a published reply first and counts it on the focused post', async () => {
      const posted = aPost({ id: 'p5', content: 'My new reply', parentId: 'p2' });
      const sent = serveReply(posted);
      serveThreads({ p2: { post: { ...FOCUSED, replyCount: 2 }, ancestors: [] } });
      serveReplies({ p2: { '': page([REPLY, SECOND_REPLY]) } });
      await renderThread();
      await within(await findReplies()).findByText('First reply');

      await reply('My new reply');

      expect(await screen.findByText('Reply posted')).toBeVisible();
      expect(sent.body).toEqual({ content: 'My new reply', parentId: 'p2' });
      expect(texts(replies())).toEqual([
        expect.stringContaining('My new reply'),
        expect.stringContaining('First reply'),
        expect.stringContaining('Second reply'),
      ]);
      expect(within(focused() ?? document.body).getByText('3 replies')).toBeInTheDocument();
    });

    test('replaces "No replies yet" with the first reply', async () => {
      serveReply(aPost({ id: 'p5', content: 'The first word', parentId: 'p2' }));
      serveThreads({ p2: { post: FOCUSED, ancestors: [] } });
      serveReplies({ p2: { '': page([]) } });
      await renderThread();
      await within(await findReplies()).findByRole('heading', { name: 'No replies yet' });

      await reply('The first word');

      expect(await within(replies()).findByText('The first word')).toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: 'No replies yet' })).not.toBeInTheDocument();
      expect(within(focused() ?? document.body).getByText('1 reply')).toBeInTheDocument();
    });

    test("edits the viewer's reply in place, after it was counted on the focused post", async () => {
      const mine = { author: aCurrentUser(), parentId: 'p2' };
      serveReply(aPost({ ...mine, id: 'p5', content: 'A tpyo' }));
      server.use(
        http.patch('/api/posts/p5', () =>
          HttpResponse.json(
            aPost({ ...mine, id: 'p5', content: 'A typo', editedAt: new Date().toISOString() }),
          ),
        ),
      );
      serveThreads({ p2: { post: FOCUSED, ancestors: [] } });
      serveReplies({ p2: { '': page([REPLY]) } });
      await renderThread();
      await within(await findReplies()).findByText('First reply');
      await reply('A tpyo');

      await userEvent.click(await within(replies()).findByRole('button', { name: 'Edit reply' }));
      const textBox = within(replies()).getByRole('textbox', { name: 'Reply text' });
      await userEvent.clear(textBox);
      await userEvent.type(textBox, 'A typo');
      await userEvent.click(within(replies()).getByRole('button', { name: 'Save' }));

      expect(await screen.findByText('Reply updated')).toBeVisible();
      expect(texts(replies())).toEqual([
        expect.stringContaining('A typo'),
        expect.stringContaining('First reply'),
      ]);
    });

    test('keeps counting new replies on a focused post that was edited', async () => {
      const own = { ...FOCUSED, author: aCurrentUser(), parentId: null, replyCount: 2 };
      server.use(
        http.patch('/api/posts/p2', () =>
          HttpResponse.json({
            ...own,
            content: 'Edited post',
            editedAt: new Date().toISOString(),
          }),
        ),
      );
      serveReply(aPost({ id: 'p5', content: 'My new reply', parentId: 'p2' }));
      serveThreads({ p2: { post: own, ancestors: [] } });
      serveReplies({ p2: { '': page([]) } });
      await renderThread();

      await userEvent.click(await screen.findByRole('button', { name: 'Edit post' }));
      await userEvent.type(screen.getByRole('textbox', { name: 'Post text' }), '!');
      await userEvent.click(screen.getByRole('button', { name: 'Save' }));
      expect(await screen.findByText('Edited post')).toBeInTheDocument();
      await userEvent.type(
        screen.getByRole('textbox', { name: 'Reply to @alice' }),
        'My new reply',
      );
      await userEvent.click(screen.getByRole('button', { name: 'Reply' }));

      expect(await screen.findByText('My new reply')).toBeInTheDocument();
      expect(focused()).toHaveTextContent('Edited post');
      expect(focused()).toHaveTextContent('3 replies');
    });

    test('is not offered on a deleted post', async () => {
      serveThreads({ d2: { post: aTombstone({ id: 'd2' }), ancestors: [] } });
      serveReplies({ d2: { '': page([REPLY]) } });
      await renderThread('/post/d2');

      await within(await findReplies()).findByText('First reply');
      expect(screen.queryByRole('form', { name: 'Reply' })).not.toBeInTheDocument();
    });
  });

  describe('deleting', () => {
    const mine = { author: aCurrentUser() };

    function acceptDeletes() {
      server.use(http.delete('/api/posts/:id', () => new HttpResponse(null, { status: 204 })));
    }

    async function deleteIn(container: HTMLElement, name: string) {
      await userEvent.click(within(container).getByRole('button', { name }));
      await userEvent.click(
        within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }),
      );
    }

    const focusedCard = () => focused() ?? document.body;

    test('removes a reply without replies and takes it off the count', async () => {
      acceptDeletes();
      serveThreads({ p2: { post: { ...FOCUSED, replyCount: 2 }, ancestors: [] } });
      serveReplies({ p2: { '': page([{ ...REPLY, ...mine }, SECOND_REPLY]) } });
      await renderThread();
      await within(await findReplies()).findByText('First reply');

      await deleteIn(replies(), 'Delete reply');

      expect(await screen.findByText('Reply deleted')).toBeVisible();
      expect(texts(replies())).toEqual([expect.stringContaining('Second reply')]);
      expect(within(focusedCard()).getByText('1 reply')).toBeInTheDocument();
    });

    test('keeps a reply with replies as a tombstone, off the count', async () => {
      acceptDeletes();
      serveThreads({ p2: { post: { ...FOCUSED, replyCount: 2 }, ancestors: [] } });
      serveReplies({ p2: { '': page([{ ...REPLY, ...mine, replyCount: 1 }, SECOND_REPLY]) } });
      await renderThread();
      await within(await findReplies()).findByText('First reply');

      await deleteIn(replies(), 'Delete reply');

      expect(await screen.findByText('Reply deleted')).toBeVisible();
      expect(texts(replies())).toEqual([
        expect.stringContaining('This post was deleted'),
        expect.stringContaining('Second reply'),
      ]);
      expect(within(focusedCard()).getByText('1 reply')).toBeInTheDocument();
    });

    test('turns a deleted ancestor into a tombstone', async () => {
      acceptDeletes();
      serveThreads({ p2: { post: FOCUSED, ancestors: [{ ...ROOT, ...mine }] } });
      serveReplies({ p2: { '': page([]) } });
      await renderThread();
      await screen.findByText('Focused post');

      await deleteIn(earlier(), 'Delete post');

      expect(await screen.findByText('Post deleted')).toBeVisible();
      expect(texts(earlier())).toEqual([expect.stringContaining('This post was deleted')]);
      expect(focused()).toHaveTextContent('Focused post');
    });

    test('keeps the focused post as a tombstone, without a reply box, while it has replies', async () => {
      acceptDeletes();
      serveThreads({ p2: { post: { ...FOCUSED, ...mine, replyCount: 1 }, ancestors: [] } });
      serveReplies({ p2: { '': page([REPLY]) } });
      const { router } = await renderThread();
      await within(await findReplies()).findByText('First reply');

      await deleteIn(focusedCard(), 'Delete reply');

      expect(await screen.findByText('Reply deleted')).toBeVisible();
      expect(focused()).toHaveTextContent('This post was deleted');
      expect(focused()).toHaveFocus();
      expect(texts(replies())).toEqual([expect.stringContaining('First reply')]);
      expect(screen.queryByRole('form', { name: 'Reply' })).not.toBeInTheDocument();
      expect(router.state.location.pathname).toBe('/post/p2');
    });

    test('keeps the focused post while its only reply is a tombstone with replies of its own', async () => {
      acceptDeletes();
      serveThreads({ p2: { post: { ...FOCUSED, ...mine, replyCount: 0 }, ancestors: [] } });
      serveReplies({ p2: { '': page([aTombstone({ id: 'd1', parentId: 'p2' })]) } });
      const { router } = await renderThread();
      await within(await findReplies()).findByText('This post was deleted');

      await deleteIn(focusedCard(), 'Delete reply');

      expect(await screen.findByText('Reply deleted')).toBeVisible();
      expect(router.state.location.pathname).toBe('/post/p2');
    });

    test('goes back to the previous page when the focused post had no replies', async () => {
      acceptDeletes();
      serveThreads({
        p1: { post: ROOT, ancestors: [] },
        p3: { post: { ...REPLY, ...mine }, ancestors: [ROOT] },
      });
      serveReplies({ p1: { '': page([]) }, p3: { '': page([]) } });
      const { router } = await renderThread('/post/p1');
      await screen.findByText('Root post');
      await act(() => router.navigate('/post/p3'));
      await screen.findByText('First reply');

      await deleteIn(focusedCard(), 'Delete reply');

      await waitFor(() => expect(router.state.location.pathname).toBe('/post/p1'));
      expect(await screen.findByText('Reply deleted')).toBeVisible();
    });

    test('stays on the page the viewer moved to while the delete was in flight', async () => {
      let release = () => {};
      const released = new Promise<void>((resolve) => {
        release = resolve;
      });
      server.use(
        http.delete('/api/posts/p3', async () => {
          await released;
          return new HttpResponse(null, { status: 204 });
        }),
      );
      serveThreads({
        p1: { post: ROOT, ancestors: [] },
        p3: { post: { ...REPLY, ...mine }, ancestors: [ROOT] },
      });
      serveReplies({ p1: { '': page([]) }, p3: { '': page([]) } });
      const { router } = await renderThread('/post/p3');
      await screen.findByText('First reply');
      await deleteIn(focusedCard(), 'Delete reply');

      await act(() => router.navigate('/post/p1'));
      release();

      expect(await screen.findByText('Reply deleted')).toBeVisible();
      expect(router.state.location.pathname).toBe('/post/p1');
    });

    test('goes home when such a post was opened directly', async () => {
      acceptDeletes();
      serveThreads({ p2: { post: { ...FOCUSED, ...mine }, ancestors: [] } });
      serveReplies({ p2: { '': page([]) } });
      const { router } = await renderThread();
      await screen.findByText('Focused post');

      await deleteIn(focusedCard(), 'Delete reply');

      await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    });
  });

  describe('posts deleted by others', () => {
    test('keeps the focused post as a tombstone without a reply box, and stays', async () => {
      serveThreads({ p2: { post: FOCUSED, ancestors: [ROOT] } });
      serveReplies({ p2: { '': page([]) } });
      const { router } = await renderThread();
      await screen.findByText('Focused post');
      serverConnect();
      expect(screen.getByRole('form', { name: 'Reply' })).toBeInTheDocument();

      serverPush('post:deleted', { postId: 'p2' });

      expect(focused()).toHaveTextContent('This post was deleted');
      expect(screen.queryByRole('form', { name: 'Reply' })).not.toBeInTheDocument();
      expect(router.state.location.pathname).toBe('/post/p2');
    });

    test('keeps a deleted reply in place as a tombstone, and the reply box', async () => {
      serveThreads({ p2: { post: { ...FOCUSED, replyCount: 2 }, ancestors: [] } });
      serveReplies({ p2: { '': page([REPLY, SECOND_REPLY]) } });
      await renderThread();
      await within(await findReplies()).findByText('First reply');
      serverConnect();

      serverPush('post:deleted', { postId: 'p3' });

      expect(texts(replies())).toEqual([
        'This post was deleted',
        expect.stringContaining('Second reply'),
      ]);
      expect(screen.getByRole('form', { name: 'Reply' })).toBeInTheDocument();
    });
  });

  test('goes home from Back when the thread was opened directly', async () => {
    serveThreads({ p2: { post: FOCUSED, ancestors: [] } });
    serveReplies({ p2: { '': page([]) } });
    const { router } = await renderThread();

    await userEvent.click(screen.getByRole('button', { name: 'Back' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
  });
});
