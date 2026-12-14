import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, test, vi } from 'vitest';
import { RadioGroup } from './RadioGroup';
import type { RadioOption } from './RadioGroup';

type Size = 'small' | 'large';

const OPTIONS: readonly RadioOption<Size>[] = [
  { value: 'small', label: 'Small', description: 'Fits more on screen' },
  { value: 'large', label: 'Large' },
];

describe('RadioGroup', () => {
  test('is a group named by its legend, with a radio per option', () => {
    render(<RadioGroup legend="Size" options={OPTIONS} value="small" onChange={vi.fn()} />);

    const group = screen.getByRole('group', { name: 'Size' });
    expect(group).toBeInTheDocument();
    expect(screen.getAllByRole('radio')).toHaveLength(2);
  });

  test('checks the option matching the value', () => {
    render(<RadioGroup legend="Size" options={OPTIONS} value="large" onChange={vi.fn()} />);

    expect(screen.getByRole('radio', { name: 'Large' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Small' })).not.toBeChecked();
  });

  test('describes an option by its description', () => {
    render(<RadioGroup legend="Size" options={OPTIONS} value="small" onChange={vi.fn()} />);

    expect(screen.getByRole('radio', { name: 'Small' })).toHaveAccessibleDescription(
      'Fits more on screen',
    );
    expect(screen.getByRole('radio', { name: 'Large' })).not.toHaveAttribute('aria-describedby');
  });

  test('a click asks for that option, leaving the value to the parent', async () => {
    const onChange = vi.fn();
    render(<RadioGroup legend="Size" options={OPTIONS} value="small" onChange={onChange} />);

    await userEvent.click(screen.getByRole('radio', { name: 'Large' }));

    expect(onChange).toHaveBeenCalledExactlyOnceWith('large');
    expect(screen.getByRole('radio', { name: 'Small' })).toBeChecked();
  });

  test('arrow keys move to the next option', async () => {
    const onChange = vi.fn();
    render(<RadioGroup legend="Size" options={OPTIONS} value="small" onChange={onChange} />);

    screen.getByRole('radio', { name: 'Small' }).focus();
    await userEvent.keyboard('{ArrowDown}');

    expect(onChange).toHaveBeenCalledWith('large');
  });

  test('can hide its legend while keeping the group named', () => {
    render(
      <RadioGroup
        legend="Size"
        isLegendHidden
        options={OPTIONS}
        value="small"
        onChange={vi.fn()}
      />,
    );

    expect(screen.getByRole('group', { name: 'Size' })).toBeInTheDocument();
    expect(screen.getByText('Size')).toHaveClass('sr-only');
  });
});
