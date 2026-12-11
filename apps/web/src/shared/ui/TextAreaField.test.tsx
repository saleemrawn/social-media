import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, test, vi } from 'vitest';
import { TextAreaField } from './TextAreaField';

describe('TextAreaField', () => {
  test('labels its text box and forwards textarea props', async () => {
    const onChange = vi.fn();
    render(<TextAreaField label="Bio" name="bio" value="" onChange={onChange} />);

    const textArea = screen.getByRole('textbox', { name: 'Bio' });
    await userEvent.type(textArea, 'a');

    expect(textArea.tagName).toBe('TEXTAREA');
    expect(textArea).toHaveAttribute('name', 'bio');
    expect(textArea).toHaveAttribute('rows', '3');
    expect(textArea).not.toHaveAttribute('aria-invalid');
    expect(onChange).toHaveBeenCalled();
  });

  test('describes the text box with its hint, and with the error instead once there is one', () => {
    const { rerender } = render(
      <TextAreaField label="Bio" hint="160 characters left" defaultValue="" />,
    );
    const textArea = screen.getByRole('textbox', { name: 'Bio' });
    expect(textArea).toHaveAccessibleDescription('160 characters left');

    rerender(
      <TextAreaField
        label="Bio"
        hint="160 characters left"
        error="Bio must be at most 160 characters"
        defaultValue=""
      />,
    );

    expect(textArea).toHaveAttribute('aria-invalid', 'true');
    expect(textArea).toHaveAccessibleDescription('Bio must be at most 160 characters');
  });
});
