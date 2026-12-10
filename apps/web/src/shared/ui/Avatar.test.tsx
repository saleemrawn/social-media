import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, test } from 'vitest';
import { Avatar } from './Avatar';

describe('Avatar', () => {
  test('shows the image with the name as alt text', () => {
    render(<Avatar src="/uploads/avatars/a.webp" name="Ada Lovelace" />);

    expect(screen.getByRole('img', { name: 'Ada Lovelace' })).toHaveAttribute(
      'src',
      '/uploads/avatars/a.webp',
    );
  });

  test('falls back to initials when there is no image', () => {
    render(<Avatar src={null} name="Ada Lovelace" />);

    expect(screen.getByRole('img', { name: 'Ada Lovelace' })).toHaveTextContent('AL');
  });

  test('falls back to initials when the image fails, and retries a new src', () => {
    const { rerender } = render(<Avatar src="/broken.webp" name="Ada Lovelace" />);

    fireEvent.error(screen.getByRole('img', { name: 'Ada Lovelace' }));
    expect(screen.getByRole('img', { name: 'Ada Lovelace' })).toHaveTextContent('AL');

    rerender(<Avatar src="/fixed.webp" name="Ada Lovelace" />);
    expect(screen.getByRole('img', { name: 'Ada Lovelace' })).toHaveAttribute('src', '/fixed.webp');
  });

  test('shows a user icon when the name gives no initials', () => {
    render(<Avatar src={null} name=" " size="lg" />);

    const avatar = screen.getByRole('img');
    expect(avatar).toHaveTextContent('');
    expect(avatar.querySelector('svg')).toBeInTheDocument();
  });
});
