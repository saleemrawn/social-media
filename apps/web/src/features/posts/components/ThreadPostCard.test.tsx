import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, test } from 'vitest';
import type { ThreadPost } from '@odin/shared';
import { Providers } from '@/app/Providers';
import { setSession } from '@/shared/api';
import { anAuthResponse, anUnavailablePost, aPost } from '@/test/fixtures';
import { ThreadPostCard } from './ThreadPostCard';

function renderCard(post: ThreadPost) {
  setSession(anAuthResponse());
  render(
    <Providers>
      <MemoryRouter>
        <ThreadPostCard post={post} />
      </MemoryRouter>
    </Providers>,
  );
  return screen.getByRole('article');
}

describe('ThreadPostCard', () => {
  test('shows a placeholder, with no link, for a post the viewer cannot see', () => {
    const card = renderCard(anUnavailablePost({ id: 'u1' }));

    expect(card).toHaveAccessibleName('Unavailable post');
    expect(card).toHaveTextContent('This post is unavailable');
    expect(within(card).queryByRole('link')).not.toBeInTheDocument();
  });

  test('shows a visible post as a post card', () => {
    const card = renderCard(aPost({ content: 'Visible words' }));

    expect(card).toHaveAccessibleName('Bob Builder');
    expect(card).toHaveTextContent('Visible words');
  });
});
