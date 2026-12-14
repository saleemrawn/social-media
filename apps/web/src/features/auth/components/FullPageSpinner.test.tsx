import { render, screen } from '@testing-library/react';
import { describe, expect, test } from 'vitest';
import { FullPageSpinner } from './FullPageSpinner';

describe('FullPageSpinner', () => {
  test('announces loading while the mark plays its intro', () => {
    const { container } = render(<FullPageSpinner />);

    expect(screen.getByRole('status')).toHaveTextContent('Loading');
    expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    expect(container.querySelector('.odin-wing-a')).toBeInTheDocument();
  });
});
