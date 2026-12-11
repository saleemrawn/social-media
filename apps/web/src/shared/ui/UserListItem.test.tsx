import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, test } from 'vitest';
import { aUserSummary } from '@/test/fixtures';
import { UserListItem } from './UserListItem';

function renderItem(user = aUserSummary()) {
  return render(
    <MemoryRouter>
      <UserListItem user={user} />
    </MemoryRouter>,
  );
}

describe('UserListItem', () => {
  test("links to the user's profile, named by display name and username", () => {
    renderItem(aUserSummary({ username: 'bob', displayName: 'Bob Builder' }));

    const link = screen.getByRole('link', { name: /Bob Builder/ });
    expect(link).toHaveAttribute('href', '/bob');
    expect(link).toHaveTextContent('@bob');
  });

  test('shows the avatar', () => {
    renderItem(aUserSummary({ displayName: 'Bob Builder', avatarUrl: '/uploads/avatars/b.webp' }));

    expect(screen.getByRole('img', { name: 'Bob Builder' })).toHaveAttribute(
      'src',
      '/uploads/avatars/b.webp',
    );
  });

  test('marks a private account', () => {
    renderItem(aUserSummary({ isPrivate: true }));

    expect(screen.getByRole('img', { name: 'Private account' })).toBeInTheDocument();
  });

  test('has no private badge for a public account', () => {
    renderItem(aUserSummary({ isPrivate: false }));

    expect(screen.queryByRole('img', { name: 'Private account' })).not.toBeInTheDocument();
  });
});
