import { render, screen } from '@testing-library/react';
import { describe, expect, test } from 'vitest';
import { EmptyState } from './EmptyState';

describe('EmptyState', () => {
  test('shows a title as a heading and an optional description', () => {
    render(<EmptyState title="Nothing here">Try again later.</EmptyState>);

    expect(screen.getByRole('heading', { level: 2, name: 'Nothing here' })).toBeInTheDocument();
    expect(screen.getByText('Try again later.')).toBeInTheDocument();
  });

  test('renders without a description', () => {
    const { container } = render(<EmptyState title="Nothing here" />);

    expect(container.querySelectorAll('p')).toHaveLength(0);
  });
});
