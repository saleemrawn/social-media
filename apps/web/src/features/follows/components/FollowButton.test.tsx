import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, test, vi } from 'vitest';
import type { FollowStatus } from '../followState';
import { FollowButton } from './FollowButton';

function renderButton(status: FollowStatus, isPrivate = false) {
  const onToggle = vi.fn();
  render(<FollowButton status={status} isPrivate={isPrivate} onToggle={onToggle} />);
  return { onToggle };
}

describe('FollowButton', () => {
  test.each([
    ['none', false, 'Follow'],
    ['none', true, 'Request to follow'],
    ['following', false, 'Following'],
    ['requested', true, 'Requested'],
  ] as const)('shows %s (private: %s) as "%s"', (status, isPrivate, label) => {
    renderButton(status, isPrivate);

    expect(screen.getByRole('button', { name: label })).toBeInTheDocument();
  });

  test.each([
    ['following', 'Unfollow'],
    ['requested', 'Cancel request'],
  ] as const)('hints what clicking "%s" does', (status, hint) => {
    renderButton(status);

    expect(screen.getByRole('button')).toHaveAttribute('title', hint);
  });

  test('calls onToggle when clicked', async () => {
    const { onToggle } = renderButton('none');

    await userEvent.click(screen.getByRole('button', { name: 'Follow' }));

    expect(onToggle).toHaveBeenCalledOnce();
  });
});
