import { render } from '@testing-library/react';
import { describe, expect, test } from 'vitest';
import { Lockup } from './Lockup';

describe('Lockup', () => {
  test('sets the mark beside the wordmark', () => {
    const { container } = render(<Lockup />);

    expect(container.querySelector('svg')).toBeInTheDocument();
    expect(container).toHaveTextContent('odin');
  });

  test('passes a class through for sizing', () => {
    const { container } = render(<Lockup className="text-3xl" />);

    expect(container.firstChild).toHaveClass('text-3xl');
  });
});
