import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, test, vi } from 'vitest';
import { Tabs } from './Tabs';

type Tab = 'posts' | 'replies' | 'likes';
const ITEMS = [
  { value: 'posts', label: 'Posts' },
  { value: 'replies', label: 'Replies' },
  { value: 'likes', label: 'Likes' },
] as const;

function ControlledTabs({ onChange }: { onChange?: (value: Tab) => void }) {
  const [value, setValue] = useState<Tab>('posts');
  const handleChange = (next: Tab) => {
    setValue(next);
    onChange?.(next);
  };
  return (
    <Tabs items={ITEMS} value={value} onChange={handleChange} label="Profile">
      Panel: {value}
    </Tabs>
  );
}

describe('Tabs', () => {
  test('marks the selected tab and labels the panel with it', () => {
    render(<ControlledTabs />);

    const selected = screen.getByRole('tab', { name: 'Posts' });
    expect(screen.getByRole('tablist', { name: 'Profile' })).toBeInTheDocument();
    expect(selected).toHaveAttribute('aria-selected', 'true');
    expect(selected).toHaveAttribute('tabindex', '0');
    expect(screen.getByRole('tab', { name: 'Likes' })).toHaveAttribute('tabindex', '-1');
    expect(screen.getByRole('tabpanel', { name: 'Posts' })).toHaveTextContent('Panel: posts');
  });

  test('selects a tab on click', async () => {
    const onChange = vi.fn();
    render(<ControlledTabs onChange={onChange} />);

    await userEvent.click(screen.getByRole('tab', { name: 'Replies' }));

    expect(onChange).toHaveBeenCalledWith('replies');
    expect(screen.getByRole('tabpanel')).toHaveTextContent('Panel: replies');
  });

  test('moves selection and focus with the arrow keys, wrapping at both ends', async () => {
    render(<ControlledTabs />);
    await userEvent.click(screen.getByRole('tab', { name: 'Posts' }));

    await userEvent.keyboard('{ArrowLeft}');
    expect(screen.getByRole('tab', { name: 'Likes' })).toHaveFocus();
    expect(screen.getByRole('tab', { name: 'Likes' })).toHaveAttribute('aria-selected', 'true');

    await userEvent.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: 'Posts' })).toHaveFocus();
  });

  test('jumps to the first and last tab with Home and End', async () => {
    render(<ControlledTabs />);
    await userEvent.click(screen.getByRole('tab', { name: 'Replies' }));

    await userEvent.keyboard('{End}');
    expect(screen.getByRole('tab', { name: 'Likes' })).toHaveFocus();

    await userEvent.keyboard('{Home}');
    expect(screen.getByRole('tab', { name: 'Posts' })).toHaveFocus();
  });

  test('ignores other keys', async () => {
    const onChange = vi.fn();
    render(<ControlledTabs onChange={onChange} />);
    await userEvent.click(screen.getByRole('tab', { name: 'Posts' }));
    onChange.mockClear();

    await userEvent.keyboard('{ArrowDown}');

    expect(onChange).not.toHaveBeenCalled();
  });
});
