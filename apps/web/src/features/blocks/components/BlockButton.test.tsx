import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, test, vi } from 'vitest';
import { BlockButton } from './BlockButton';

function renderButton({ isBlocking = false, isPending = false } = {}) {
  const onBlock = vi.fn();
  const onUnblock = vi.fn();
  render(
    <BlockButton
      username="bob"
      isBlocking={isBlocking}
      isPending={isPending}
      onBlock={onBlock}
      onUnblock={onUnblock}
    />,
  );
  return { onBlock, onUnblock };
}

const dialog = () => screen.queryByRole('dialog', { name: 'Block @bob?' });

describe('BlockButton', () => {
  test('offers to block the user with an icon button', () => {
    renderButton();

    expect(screen.getByRole('button', { name: 'Block @bob' })).toBeInTheDocument();
    expect(dialog()).not.toBeInTheDocument();
  });

  test('asks for confirmation, explaining what blocking does', async () => {
    renderButton();

    await userEvent.click(screen.getByRole('button', { name: 'Block @bob' }));

    expect(dialog()).toBeInTheDocument();
    expect(dialog()).toHaveTextContent(
      'You won’t see their posts, and they won’t be able to interact with you.',
    );
  });

  test('blocks nobody when cancelled', async () => {
    const { onBlock } = renderButton();
    await userEvent.click(screen.getByRole('button', { name: 'Block @bob' }));

    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(dialog()).not.toBeInTheDocument();
    expect(onBlock).not.toHaveBeenCalled();
  });

  test('blocks and closes once confirmed', async () => {
    const { onBlock } = renderButton();
    await userEvent.click(screen.getByRole('button', { name: 'Block @bob' }));

    await userEvent.click(screen.getByRole('button', { name: 'Block' }));

    expect(onBlock).toHaveBeenCalledOnce();
    expect(dialog()).not.toBeInTheDocument();
  });

  test('is disabled while blocking is in flight', () => {
    renderButton({ isPending: true });

    expect(screen.getByRole('button', { name: 'Block @bob' })).toBeDisabled();
  });

  test('offers to unblock a blocked user, without confirmation', async () => {
    const { onUnblock } = renderButton({ isBlocking: true });
    expect(screen.queryByRole('button', { name: 'Block @bob' })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Unblock' }));

    expect(onUnblock).toHaveBeenCalledOnce();
  });

  test('disables Unblock while unblocking is in flight', () => {
    renderButton({ isBlocking: true, isPending: true });

    expect(screen.getByRole('button', { name: 'Unblock' })).toBeDisabled();
  });
});
