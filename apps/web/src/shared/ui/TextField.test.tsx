import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, test, vi } from 'vitest';
import { TextField } from './TextField';

describe('TextField', () => {
  test('labels its input and forwards input props', async () => {
    const onChange = vi.fn();
    render(<TextField label="Email" name="email" type="email" value="" onChange={onChange} />);

    const input = screen.getByRole('textbox', { name: 'Email' });
    await userEvent.type(input, 'a');

    expect(input).toHaveAttribute('type', 'email');
    expect(input).toHaveAttribute('name', 'email');
    expect(input).not.toHaveAttribute('aria-invalid');
    expect(onChange).toHaveBeenCalled();
  });

  test('marks the input invalid and describes it with the error', () => {
    render(<TextField label="Username" error="Username is required" defaultValue="" />);

    const input = screen.getByRole('textbox', { name: 'Username' });

    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAccessibleDescription('Username is required');
  });

  test('shows a hint as the description when there is no error', () => {
    render(<TextField label="Username" hint="Letters, numbers and underscores" defaultValue="" />);

    expect(screen.getByRole('textbox', { name: 'Username' })).toHaveAccessibleDescription(
      'Letters, numbers and underscores',
    );
  });
});
