import { render, screen } from '@testing-library/react';
import { describe, expect, test } from 'vitest';
import { Mark } from './Mark';

describe('Mark', () => {
  test('is decorative by default, hidden from assistive tech', () => {
    const { container } = render(<Mark />);

    const svg = container.querySelector('svg');
    expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  test('exposes a labelled mark as an image', () => {
    render(<Mark label="Odin" />);

    expect(screen.getByRole('img', { name: 'Odin' })).not.toHaveAttribute('aria-hidden');
  });

  test('draws two ravens and the eye, still unless asked to animate', () => {
    const { container } = render(<Mark />);

    expect(container.querySelectorAll('path')).toHaveLength(2);
    expect(container.querySelectorAll('circle')).toHaveLength(1);
    expect(container.querySelector('[class*="odin-"]')).toBeNull();
  });

  test('animates the ravens and the eye with animate', () => {
    const { container } = render(<Mark animate />);

    expect(container.querySelector('.odin-wing-a')).toBeInTheDocument();
    expect(container.querySelector('.odin-wing-b')).toBeInTheDocument();
    expect(container.querySelector('.odin-eye')).toBeInTheDocument();
  });
});
