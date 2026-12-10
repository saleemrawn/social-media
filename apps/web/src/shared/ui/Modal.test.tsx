import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, test, vi } from 'vitest';
import { Modal } from './Modal';

function renderModal(isOpen: boolean, onClose = vi.fn()) {
  const view = render(
    <Modal isOpen={isOpen} onClose={onClose} title="Delete post?">
      <p>This can’t be undone.</p>
    </Modal>,
  );
  return { ...view, onClose };
}

describe('Modal', () => {
  test('opens as a dialog labelled by its title, with its content', () => {
    renderModal(true);

    const dialog = screen.getByRole('dialog', { name: 'Delete post?' });
    expect(dialog).toHaveAttribute('open');
    expect(screen.getByText('This can’t be undone.')).toBeInTheDocument();
  });

  test('renders no content while closed', () => {
    const { container } = renderModal(false);

    expect(container.querySelector('dialog')).not.toHaveAttribute('open');
    expect(screen.queryByText('This can’t be undone.')).not.toBeInTheDocument();
  });

  test('closes the dialog when isOpen turns false', () => {
    const { container, rerender, onClose } = renderModal(true);

    rerender(
      <Modal isOpen={false} onClose={onClose} title="Delete post?">
        <p>This can’t be undone.</p>
      </Modal>,
    );

    expect(container.querySelector('dialog')).not.toHaveAttribute('open');
  });

  test('asks the parent to close from the close button', async () => {
    const { onClose } = renderModal(true);

    await userEvent.click(screen.getByRole('button', { name: 'Close' }));

    expect(onClose).toHaveBeenCalledOnce();
  });

  test('asks the parent to close on Escape (cancel) and keeps the dialog open meanwhile', () => {
    const { onClose } = renderModal(true);
    const dialog = screen.getByRole('dialog');

    const cancel = new Event('cancel', { cancelable: true });
    fireEvent(dialog, cancel);

    expect(onClose).toHaveBeenCalledOnce();
    expect(cancel.defaultPrevented).toBe(true);
  });

  test('asks the parent to close on a backdrop click but not on a content click', async () => {
    const { onClose } = renderModal(true);

    await userEvent.click(screen.getByText('This can’t be undone.'));
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('dialog'));
    expect(onClose).toHaveBeenCalledOnce();
  });
});
