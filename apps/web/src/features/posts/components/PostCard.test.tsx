import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, test } from 'vitest';
import type { PostDTO } from '@odin/shared';
import { aPost, aUserSummary } from '@/test/fixtures';
import { PostCard } from './PostCard';

const MINUTE_MS = 60_000;

function minutesAgo(minutes: number): string {
  return new Date(Date.now() - minutes * MINUTE_MS).toISOString();
}

function renderCard(post: PostDTO) {
  render(
    <MemoryRouter>
      <PostCard post={post} />
    </MemoryRouter>,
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
    const { container } = render(
      <MemoryRouter>
        <PostCard post={aPost()} />
      </MemoryRouter>,
    );

    const avatarLink = container.querySelector('a[aria-hidden="true"]');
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

  test('shows the reply and like counts', () => {
    const card = renderCard(aPost({ replyCount: 3, likeCount: 1 }));

    expect(within(card).getByText('3 replies')).toBeInTheDocument();
    expect(within(card).getByText('1 like')).toBeInTheDocument();
  });

  test('uses the singular and plural forms of each count', () => {
    const card = renderCard(aPost({ replyCount: 1, likeCount: 0 }));

    expect(within(card).getByText('1 reply')).toBeInTheDocument();
    expect(within(card).getByText('0 likes')).toBeInTheDocument();
  });

  test("says when the like is the viewer's own", () => {
    const card = renderCard(aPost({ likeCount: 2, likedByMe: true }));

    expect(within(card).getByText('2 likes, including yours')).toBeInTheDocument();
  });
});
