import { render, screen } from '@testing-library/react';
import { Heart } from 'lucide-react';
import { describe, expect, test } from 'vitest';
import { Icon, ICON_SIZE, ICON_STROKE_WIDTH } from './Icon';

describe('Icon', () => {
  test('renders decorative icons hidden from assistive tech, with the app defaults', () => {
    const { container } = render(<Icon icon={Heart} />);

    const svg = container.querySelector('svg');
    expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(svg).toHaveAttribute('width', String(ICON_SIZE));
    expect(svg).toHaveAttribute('stroke-width', String(ICON_STROKE_WIDTH));
  });

  test('exposes a labelled icon as an image', () => {
    render(<Icon icon={Heart} label="Liked" />);

    const icon = screen.getByRole('img', { name: 'Liked' });
    expect(icon).not.toHaveAttribute('aria-hidden');
  });

  test('lets callers override size and stroke width', () => {
    const { container } = render(<Icon icon={Heart} size={16} strokeWidth={2} />);

    const svg = container.querySelector('svg');
    expect(svg).toHaveAttribute('width', '16');
    expect(svg).toHaveAttribute('stroke-width', '2');
  });
});
