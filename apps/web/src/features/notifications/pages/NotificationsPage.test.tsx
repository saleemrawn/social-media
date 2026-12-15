import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, test } from 'vitest';
import type { MarkNotificationsReadRequest, NotificationDTO, Paginated } from '@odin/shared';
import { serverConnect, serverPush } from '@/test/fakeSocket';
import { aCurrentUser, aNotification, aPost, aPostImage, aUserSummary } from '@/test/fixtures';
import { renderRoute } from '@/test/renderRoute';
import { apiError, server } from '@/test/server';

const ALICE = aCurrentUser();
const CAROL = aUserSummary({ id: 'carol-id', username: 'carol', displayName: 'Carol Danvers' });
const DAVE = aUserSummary({ id: 'dave-id', username: 'dave', displayName: 'Dave Lister' });
const ERIN = aUserSummary({ id: 'erin-id', username: 'erin', displayName: 'Erin Hannon' });
const FRED = aUserSummary({ id: 'fred-id', username: 'fred', displayName: 'Fred Flint' });
const GINA = aUserSummary({ id: 'gina-id', username: 'gina', displayName: 'Gina Linetti' });

const LIKED_POST = aPost({
  id: 'liked-post',
  author: aUserSummary({ id: ALICE.id, username: 'alice', displayName: 'Alice Liddell' }),
  content: 'My post about https://example.com',
});
const REPLY = aPost({
  id: 'reply-post',
  author: DAVE,
  parentId: 'liked-post',
  content: 'A reply to you',
});

const page = <T,>(items: T[], nextCursor: string | null = null): Paginated<T> => ({
  items,
  nextCursor,
});

/** Answers `GET /notifications` with `pages[cursor ?? '']`, failing for anything else. */
function serveNotifications(pages: Record<string, Paginated<NotificationDTO>>) {
  server.use(
    http.get('/api/notifications', ({ request }) => {
      const cursor = new URL(request.url).searchParams.get('cursor') ?? '';
      const result = pages[cursor];
      return result ? HttpResponse.json(result) : apiError(500, 'INTERNAL_ERROR', 'No such page');
    }),
  );
}

/**
 * Records every `POST /notifications/read` body. The unread count starts at `unread` and
 * drops to 0 once a mark-read succeeds, as the API's would.
 */
function serveMarkRead({ unread = 0, fail = false } = {}) {
  const bodies: MarkNotificationsReadRequest[] = [];
  let count = unread;
  server.use(
    http.get('/api/notifications/unread-count', () => HttpResponse.json({ count })),
    http.post('/api/notifications/read', async ({ request }) => {
      bodies.push((await request.json()) as MarkNotificationsReadRequest);
      if (fail) return apiError(500, 'INTERNAL_ERROR', 'Mark read failed');
      count = 0;
      return new HttpResponse(null, { status: 204 });
    }),
  );
  return bodies;
}

async function renderPage() {
  const result = renderRoute('/notifications', { signedInAs: ALICE });
  await screen.findByRole('heading', { level: 1, name: 'Notifications' });
  return result;
}

const notification = (name: string) => screen.findByRole('article', { name });

describe('NotificationsPage', () => {
  test('describes each kind of notification, linking to the actor', async () => {
    serveMarkRead();
    serveNotifications({
      '': page([
        aNotification({ id: 'n1', type: 'LIKE', actor: CAROL, post: LIKED_POST, read: true }),
        aNotification({ id: 'n2', type: 'REPLY', actor: DAVE, post: REPLY, read: true }),
        aNotification({ id: 'n3', type: 'FOLLOW', actor: ERIN, read: true }),
        aNotification({ id: 'n4', type: 'FOLLOW_REQUEST', actor: FRED, read: true }),
        aNotification({ id: 'n5', type: 'FOLLOW_ACCEPTED', actor: GINA, read: true }),
      ]),
    });
    await renderPage();

    const like = await notification('Carol Danvers liked your post');
    expect(within(like).getByRole('link', { name: 'Carol Danvers' })).toHaveAttribute(
      'href',
      '/carol',
    );
    expect(await notification('Dave Lister replied to your post')).toBeInTheDocument();
    expect(await notification('Erin Hannon followed you')).toBeInTheDocument();
    expect(await notification('Fred Flint requested to follow you')).toBeInTheDocument();
    expect(await notification('Gina Linetti accepted your follow request')).toBeInTheDocument();
  });

  test("shows the liked post's text as one link to it", async () => {
    serveMarkRead();
    serveNotifications({
      '': page([aNotification({ type: 'LIKE', actor: CAROL, post: LIKED_POST, read: true })]),
    });
    await renderPage();

    const like = await notification('Carol Danvers liked your post');
    expect(
      within(like).getByRole('link', { name: 'My post about https://example.com' }),
    ).toHaveAttribute('href', '/post/liked-post');
    // The URL inside stays plain text: a link can't hold another.
    expect(within(like).queryByRole('link', { name: 'https://example.com' })).toBeNull();
  });

  test.each([
    [1, 'Photo'],
    [3, '3 photos'],
  ])('names a liked post without text by its %i image(s)', async (count, excerpt) => {
    serveMarkRead();
    const post = aPost({
      ...LIKED_POST,
      content: '',
      images: Array.from({ length: count }, (_, index) =>
        aPostImage({ url: `/uploads/posts/${index}.webp` }),
      ),
    });
    serveNotifications({
      '': page([aNotification({ type: 'LIKE', actor: CAROL, post, read: true })]),
    });
    await renderPage();

    const like = await notification('Carol Danvers liked your post');
    expect(within(like).getByRole('link', { name: excerpt })).toHaveAttribute(
      'href',
      '/post/liked-post',
    );
  });

  test('shows a reply as a post card that can be liked', async () => {
    serveMarkRead();
    serveNotifications({
      '': page([aNotification({ type: 'REPLY', actor: DAVE, post: REPLY, read: true })]),
    });
    await renderPage();

    const reply = await notification('Dave Lister replied to your post');
    expect(within(reply).getByText('A reply to you')).toBeInTheDocument();
    expect(within(reply).getByRole('button', { name: 'Like, 0 likes' })).toBeInTheDocument();
  });

  test('shows how long ago each notification arrived', async () => {
    serveMarkRead();
    const createdAt = new Date(Date.now() - 5 * 60_000).toISOString();
    serveNotifications({ '': page([aNotification({ actor: ERIN, read: true, createdAt })]) });
    await renderPage();

    const follow = await notification('Erin Hannon followed you');
    expect(within(follow).getByText('5m')).toHaveAttribute('dateTime', createdAt);
  });

  test('marks the unread notifications it shows read, which clears the badge', async () => {
    const bodies = serveMarkRead({ unread: 2 });
    serveNotifications({
      '': page([
        aNotification({ id: 'n1', actor: CAROL }),
        aNotification({ id: 'n2', actor: DAVE, read: true }),
        aNotification({ id: 'n3', actor: ERIN }),
      ]),
    });
    await renderPage();

    await waitFor(() => expect(bodies).toEqual([{ ids: ['n1', 'n3'] }]));
    expect(await screen.findByRole('link', { name: 'Notifications' })).toBeInTheDocument();
  });

  test('keeps the notifications that were unread highlighted as new', async () => {
    serveMarkRead({ unread: 1 });
    serveNotifications({
      '': page([
        aNotification({ id: 'n1', actor: CAROL }),
        aNotification({ id: 'n2', actor: DAVE, read: true }),
      ]),
    });
    await renderPage();

    const unread = await notification('Carol Danvers followed you');
    await screen.findByRole('link', { name: 'Notifications' });
    expect(within(unread).getByText('New')).toBeInTheDocument();
    const read = await notification('Dave Lister followed you');
    expect(within(read).queryByText('New')).not.toBeInTheDocument();
  });

  test('marks each later page as it loads, never an id twice', async () => {
    const bodies = serveMarkRead({ unread: 2 });
    serveNotifications({
      '': page([aNotification({ id: 'n1', actor: CAROL })], 'cursor-2'),
      'cursor-2': page([
        aNotification({ id: 'n2', actor: DAVE }),
        aNotification({ id: 'n3', actor: ERIN, read: true }),
      ]),
    });
    await renderPage();
    await waitFor(() => expect(bodies).toHaveLength(1));

    await userEvent.click(screen.getByRole('button', { name: 'View more' }));

    expect(await notification('Dave Lister followed you')).toBeInTheDocument();
    await waitFor(() => expect(bodies).toEqual([{ ids: ['n1'] }, { ids: ['n2'] }]));
  });

  test('shows no toast when marking read fails, and tries again with the next page', async () => {
    const bodies = serveMarkRead({ unread: 2, fail: true });
    serveNotifications({
      '': page([aNotification({ id: 'n1', actor: CAROL })], 'cursor-2'),
      'cursor-2': page([aNotification({ id: 'n2', actor: DAVE })]),
    });
    await renderPage();
    await waitFor(() => expect(bodies).toHaveLength(1));

    await userEvent.click(screen.getByRole('button', { name: 'View more' }));

    await waitFor(() => expect(bodies).toEqual([{ ids: ['n1'] }, { ids: ['n1', 'n2'] }]));
    expect(screen.queryByText('Mark read failed')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Notifications, 2 unread' })).toBeInTheDocument();
  });

  test('marks each notification read once under StrictMode', async () => {
    const bodies = serveMarkRead({ unread: 1 });
    serveNotifications({ '': page([aNotification({ id: 'n1', actor: CAROL })]) });
    renderRoute('/notifications', { signedInAs: ALICE, isStrict: true });

    expect(await notification('Carol Danvers followed you')).toBeInTheDocument();
    await screen.findByRole('link', { name: 'Notifications' });
    expect(bodies).toEqual([{ ids: ['n1'] }]);
  });

  test('says when there are no notifications', async () => {
    const bodies = serveMarkRead();
    serveNotifications({ '': page([]) });
    await renderPage();

    expect(
      await screen.findByRole('heading', { name: 'No notifications yet' }),
    ).toBeInTheDocument();
    expect(bodies).toEqual([]);
  });

  test('offers to try again when the list fails to load', async () => {
    serveMarkRead();
    serveNotifications({ '': page([aNotification({ actor: ERIN, read: true })]) });
    // Added last, so the one-off failure wins over the page above.
    server.use(
      http.get('/api/notifications', () => apiError(500, 'INTERNAL_ERROR', 'Boom'), {
        once: true,
      }),
    );
    await renderPage();

    await userEvent.click(await screen.findByRole('button', { name: 'Try again' }));

    expect(await notification('Erin Hannon followed you')).toBeInTheDocument();
  });

  describe('live notifications', () => {
    test('adds a pushed notification at the top as new, then marks it read', async () => {
      const bodies = serveMarkRead();
      serveNotifications({ '': page([aNotification({ id: 'n1', actor: DAVE, read: true })]) });
      await renderPage();
      await notification('Dave Lister followed you');
      serverConnect();

      serverPush('notification:new', {
        notification: aNotification({ id: 'live', actor: CAROL }),
      });

      const rows = within(screen.getByRole('region', { name: 'Notifications' })).getAllByRole(
        'article',
      );
      expect(rows).toHaveLength(2);
      expect(rows[0]).toHaveAccessibleName('Carol Danvers followed you');
      expect(rows[1]).toHaveAccessibleName('Dave Lister followed you');
      expect(
        within(screen.getByRole('article', { name: 'Carol Danvers followed you' })).getByText(
          'New',
        ),
      ).toBeInTheDocument();
      await waitFor(() => expect(bodies).toEqual([{ ids: ['live'] }]));
    });

    test('never lists a pushed notification twice', async () => {
      serveMarkRead();
      serveNotifications({ '': page([aNotification({ id: 'n1', actor: DAVE, read: true })]) });
      await renderPage();
      await notification('Dave Lister followed you');
      serverConnect();

      serverPush('notification:new', {
        notification: aNotification({ id: 'n1', actor: DAVE, read: true }),
      });

      expect(screen.getAllByRole('article', { name: 'Dave Lister followed you' })).toHaveLength(1);
    });
  });

  describe('follow requests tab', () => {
    function serveRequests() {
      server.use(http.get('/api/me/follow-requests', () => HttpResponse.json(page([FRED]))));
    }

    test('lists pending follow requests in their own tab', async () => {
      serveMarkRead();
      serveNotifications({ '': page([]) });
      serveRequests();
      await renderPage();

      await userEvent.click(screen.getByRole('tab', { name: 'Follow requests' }));

      const requests = await screen.findByRole('region', { name: 'Follow requests' });
      expect(await within(requests).findByText('Fred Flint')).toBeInTheDocument();
    });

    test('a follow request notification leads to the requests tab', async () => {
      serveMarkRead();
      serveNotifications({
        '': page([aNotification({ type: 'FOLLOW_REQUEST', actor: FRED, read: true })]),
      });
      serveRequests();
      await renderPage();
      const request = await notification('Fred Flint requested to follow you');

      await userEvent.click(within(request).getByRole('button', { name: 'Review requests' }));

      expect(screen.getByRole('tab', { name: 'Follow requests' })).toHaveAttribute(
        'aria-selected',
        'true',
      );
      expect(await screen.findByText('Fred Flint')).toBeInTheDocument();
    });
  });
});
