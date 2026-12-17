import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, test } from 'vitest';
import type { Paginated, PostDTO } from '@odin/shared';
import { serverConnect, serverPush, subscribedPostIds } from '@/test/fakeSocket';
import { aCurrentUser, aPost } from '@/test/fixtures';
import { renderRoute } from '@/test/renderRoute';
import { apiError, server } from '@/test/server';

const feedPage = (items: PostDTO[], nextCursor: string | null = null): Paginated<PostDTO> => ({
  items,
  nextCursor,
});

const FIRST = aPost({ id: 'p1', content: 'First post' });
const SECOND = aPost({ id: 'p2', content: 'Second post' });
const THIRD = aPost({ id: 'p3', content: 'Third post' });

/** Answers `GET /feed` with `pages[cursor ?? '']` and records each cursor asked for. */
function serveFeed(pages: Record<string, Paginated<PostDTO>>) {
  const cursors: (string | null)[] = [];
  server.use(
    http.get('/api/feed', ({ request }) => {
      const cursor = new URL(request.url).searchParams.get('cursor');
      cursors.push(cursor);
      const page = pages[cursor ?? ''];
      return page ? HttpResponse.json(page) : apiError(500, 'INTERNAL_ERROR', 'No such page');
    }),
  );
  return cursors;
}

async function renderHome() {
  const result = renderRoute('/', { signedInAs: aCurrentUser() });
  await screen.findByRole('heading', { level: 1, name: 'Home' });
  return result;
}

const feed = () => screen.getByRole('region', { name: 'Feed' });
const viewMore = () => within(feed()).getByRole('button', { name: 'View more' });
const postTexts = () =>
  within(feed())
    .queryAllByRole('article')
    .map((article) => within(article).getByText(/post/).textContent);

describe('HomePage', () => {
  test('shows the composer and the feed, newest first', async () => {
    serveFeed({ '': feedPage([FIRST, SECOND]) });
    await renderHome();

    expect(screen.getByRole('form', { name: 'New post' })).toBeInTheDocument();
    await waitFor(() => expect(postTexts()).toEqual(['First post', 'Second post']));
    expect(feed()).toHaveAttribute('aria-busy', 'false');
  });

  test('shows a spinner while the first page loads', async () => {
    let release = () => {};
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.get('/api/feed', async () => {
        await released;
        return HttpResponse.json(feedPage([FIRST]));
      }),
    );
    await renderHome();

    expect(within(feed()).getByRole('status')).toHaveTextContent('Loading feed');
    expect(feed()).toHaveAttribute('aria-busy', 'true');
    release();
    await waitFor(() => expect(postTexts()).toEqual(['First post']));
    expect(within(feed()).queryByRole('status')).not.toBeInTheDocument();
  });

  test('explains an empty feed', async () => {
    await renderHome();

    expect(
      await within(feed()).findByRole('heading', { name: 'Your feed is empty' }),
    ).toBeInTheDocument();
    expect(feed()).toHaveTextContent('Follow a few people to fill your feed.');
  });

  test('offers to try again when the feed fails to load', async () => {
    let attempts = 0;
    server.use(
      http.get('/api/feed', () => {
        attempts += 1;
        return attempts === 1
          ? apiError(500, 'INTERNAL_ERROR', 'Boom')
          : HttpResponse.json(feedPage([FIRST]));
      }),
    );
    await renderHome();

    expect(await within(feed()).findByText("Couldn't load your feed.")).toBeVisible();
    await userEvent.click(within(feed()).getByRole('button', { name: 'Try again' }));

    await waitFor(() => expect(postTexts()).toEqual(['First post']));
    expect(within(feed()).queryByText("Couldn't load your feed.")).not.toBeInTheDocument();
  });

  test('still shows the feed loading after a post was published during a retry', async () => {
    let release = () => {};
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    let attempts = 0;
    server.use(
      http.get('/api/feed', async () => {
        attempts += 1;
        if (attempts === 1) return apiError(500, 'INTERNAL_ERROR', 'Boom');
        await released;
        return HttpResponse.json(feedPage([FIRST]));
      }),
      http.post('/api/posts', () =>
        HttpResponse.json(aPost({ id: 'new', content: 'Brand new post' }), { status: 201 }),
      ),
    );
    await renderHome();
    await within(feed()).findByText("Couldn't load your feed.");
    await userEvent.type(screen.getByRole('textbox', { name: "What's happening?" }), 'Hi');
    await userEvent.click(screen.getByRole('button', { name: 'Post' }));
    await waitFor(() => expect(postTexts()).toEqual(['Brand new post']));

    await userEvent.click(within(feed()).getByRole('button', { name: 'Try again' }));

    expect(within(feed()).getByRole('status')).toHaveTextContent('Loading feed');
    release();
    await waitFor(() => expect(postTexts()).toEqual(['Brand new post', 'First post']));
  });

  test('loads the next page each time View more is clicked, until there are no more', async () => {
    const cursors = serveFeed({
      '': feedPage([FIRST], 'c1'),
      c1: feedPage([SECOND], 'c2'),
      c2: feedPage([THIRD]),
    });
    await renderHome();
    await waitFor(() => expect(postTexts()).toEqual(['First post']));
    expect(cursors).toEqual([null]);

    await userEvent.click(viewMore());
    await waitFor(() => expect(postTexts()).toEqual(['First post', 'Second post']));
    await userEvent.click(viewMore());
    await waitFor(() => expect(postTexts()).toEqual(['First post', 'Second post', 'Third post']));

    expect(cursors).toEqual([null, 'c1', 'c2']);
    expect(within(feed()).queryByRole('button', { name: 'View more' })).not.toBeInTheDocument();
  });

  test('moves the focus to the first post of the batch View more loads', async () => {
    serveFeed({ '': feedPage([FIRST], 'c1'), c1: feedPage([SECOND, THIRD]) });
    await renderHome();
    await waitFor(() => expect(postTexts()).toEqual(['First post']));

    await userEvent.click(viewMore());

    await waitFor(() =>
      expect(within(feed()).getByText('Second post').closest('li')).toHaveFocus(),
    );
  });

  test('offers to try again when a later page fails', async () => {
    let failures = 0;
    server.use(
      http.get('/api/feed', ({ request }) => {
        const cursor = new URL(request.url).searchParams.get('cursor');
        if (cursor === null) return HttpResponse.json(feedPage([FIRST], 'c1'));
        failures += 1;
        return failures === 1
          ? apiError(500, 'INTERNAL_ERROR', 'Boom')
          : HttpResponse.json(feedPage([SECOND]));
      }),
    );
    await renderHome();
    await waitFor(() => expect(postTexts()).toEqual(['First post']));

    await userEvent.click(viewMore());
    const retry = await within(feed()).findByRole('button', { name: 'Try again' });
    expect(within(feed()).getByText("Couldn't load more posts.")).toBeVisible();
    expect(within(feed()).queryByRole('button', { name: 'View more' })).not.toBeInTheDocument();
    await userEvent.click(retry);

    await waitFor(() => expect(postTexts()).toEqual(['First post', 'Second post']));
  });

  test('puts a newly published post at the top of the feed', async () => {
    serveFeed({ '': feedPage([FIRST]) });
    server.use(
      http.post('/api/posts', () =>
        HttpResponse.json(aPost({ id: 'new', content: 'Brand new post' }), { status: 201 }),
      ),
    );
    await renderHome();
    await waitFor(() => expect(postTexts()).toEqual(['First post']));

    await userEvent.type(screen.getByRole('textbox', { name: "What's happening?" }), 'Hi');
    await userEvent.click(screen.getByRole('button', { name: 'Post' }));

    await waitFor(() => expect(postTexts()).toEqual(['Brand new post', 'First post']));
  });

  test("takes the viewer's deleted post off the feed and focuses the one after it", async () => {
    const own = aPost({ id: 'own', author: aCurrentUser(), content: 'My own post' });
    serveFeed({ '': feedPage([own, SECOND]) });
    server.use(http.delete('/api/posts/own', () => new HttpResponse(null, { status: 204 })));
    await renderHome();

    await userEvent.click(await within(feed()).findByRole('button', { name: 'Delete post' }));
    await userEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }),
    );

    await waitFor(() => expect(postTexts()).toEqual(['Second post']));
    expect(within(feed()).getByRole('listitem')).toHaveFocus();
    expect(await screen.findByText('Post deleted')).toBeVisible();
  });

  test('keeps a post its author deletes in place, as a tombstone', async () => {
    serveFeed({ '': feedPage([FIRST, SECOND]) });
    await renderHome();
    await waitFor(() => expect(postTexts()).toEqual(['First post', 'Second post']));
    serverConnect();

    serverPush('post:deleted', { postId: 'p1' });

    expect(within(feed()).getAllByRole('listitem')[0]).toHaveTextContent('This post was deleted');
    expect(within(feed()).getByText('Second post')).toBeInTheDocument();
    expect(within(feed()).queryByText('First post')).not.toBeInTheDocument();
  });

  test('subscribes the posts it shows, so their like counts and deletes are live', async () => {
    serveFeed({ '': feedPage([FIRST, SECOND]) });
    await renderHome();
    serverConnect();

    await waitFor(() => expect(subscribedPostIds()).toEqual(['p1', 'p2']));
  });
});

describe('HomePage new posts banner', () => {
  const NEW = aPost({ id: 'p9', content: 'Newest post' });
  const newPostsButton = () => screen.queryByRole('button', { name: /new posts?$/ });

  async function renderConnectedHome() {
    await renderHome();
    serverConnect();
    await waitFor(() => expect(postTexts()).toEqual(['First post']));
  }

  test('stays hidden until someone the viewer follows posts', async () => {
    serveFeed({ '': feedPage([FIRST]) });
    await renderConnectedHome();

    expect(newPostsButton()).not.toBeInTheDocument();
  });

  test('counts each new post once, and announces the count', async () => {
    serveFeed({ '': feedPage([FIRST]) });
    await renderConnectedHome();

    serverPush('feed:new_post', { postId: 'p9', authorId: 'u2' });
    expect(newPostsButton()).toHaveAccessibleName('1 new post');
    serverPush('feed:new_post', { postId: 'p9', authorId: 'u2' });
    serverPush('feed:new_post', { postId: 'p10', authorId: 'u3' });

    expect(newPostsButton()).toHaveAccessibleName('2 new posts');
    // Inside a polite live region, so a screen reader hears the count change.
    expect(newPostsButton()!.closest('[role="status"]')).not.toBeNull();
  });

  test('leaves out a post the feed already shows', async () => {
    serveFeed({ '': feedPage([FIRST]) });
    await renderConnectedHome();

    serverPush('feed:new_post', { postId: FIRST.id, authorId: FIRST.author.id });

    expect(newPostsButton()).not.toBeInTheDocument();
  });

  test('loads the feed again from the top on a click, and moves focus to the heading', async () => {
    let requests = 0;
    server.use(
      http.get('/api/feed', () => {
        requests += 1;
        return HttpResponse.json(requests === 1 ? feedPage([FIRST]) : feedPage([NEW, FIRST]));
      }),
    );
    await renderConnectedHome();
    serverPush('feed:new_post', { postId: NEW.id, authorId: NEW.author.id });

    await userEvent.click(newPostsButton()!);

    await waitFor(() => expect(postTexts()).toEqual(['Newest post', 'First post']));
    expect(requests).toBe(2);
    expect(newPostsButton()).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Home' })).toHaveFocus();
  });
});
