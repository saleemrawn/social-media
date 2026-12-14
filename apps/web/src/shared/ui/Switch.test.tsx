import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, test, vi } from 'vitest';
import { Switch } from './Switch';

describe('Switch', () => {
  test('is a switch named by its label, showing its state', () => {
    render(<Switch label="Private account" isChecked onChange={vi.fn()} />);

    expect(screen.getByRole('switch', { name: 'Private account' })).toBeChecked();
  });

  test('is described by its description', () => {
    render(
      <Switch
        label="Private account"
        description="Only approved followers see your posts."
        isChecked={false}
        onChange={vi.fn()}
      />,
    );

    const toggle = screen.getByRole('switch', { name: 'Private account' });
    expect(toggle).not.toBeChecked();
    expect(toggle).toHaveAccessibleDescription('Only approved followers see your posts.');
  });

  test('has no description without one', () => {
    render(<Switch label="Private account" isChecked={false} onChange={vi.fn()} />);

    expect(screen.getByRole('switch')).not.toHaveAttribute('aria-describedby');
  });

  test.each([
    [false, true],
    [true, false],
  ])('a click while %s asks for %s, leaving the state to the parent', async (isChecked, next) => {
    const onChange = vi.fn();
    render(<Switch label="Private account" isChecked={isChecked} onChange={onChange} />);

    await userEvent.click(screen.getByRole('switch'));

    expect(onChange).toHaveBeenCalledExactlyOnceWith(next);
    expect(screen.getByRole('switch')).toHaveProperty('checked', isChecked);
  });

  test('toggles with the Space key', async () => {
    const onChange = vi.fn();
    render(<Switch label="Private account" isChecked={false} onChange={onChange} />);

    screen.getByRole('switch').focus();
    await userEvent.keyboard(' ');

    expect(onChange).toHaveBeenCalledExactlyOnceWith(true);
  });

  test('ignores clicks while disabled', async () => {
    const onChange = vi.fn();
    render(<Switch label="Private account" isChecked={false} onChange={onChange} disabled />);

    await userEvent.click(screen.getByRole('switch'));

    expect(screen.getByRole('switch')).toBeDisabled();
    expect(onChange).not.toHaveBeenCalled();
  });
});
