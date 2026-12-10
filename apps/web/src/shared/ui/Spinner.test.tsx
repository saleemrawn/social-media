import { render, screen } from '@testing-library/react';
import { describe, expect, test } from 'vitest';
import { Spinner } from './Spinner';

describe('Spinner', () => {
  test('announces a default loading status', () => {
    render(<Spinner />);

    expect(screen.getByRole('status')).toHaveTextContent('Loading');
  });

  test('announces a custom label', () => {
    render(<Spinner label="Loading posts" />);

    expect(screen.getByRole('status')).toHaveTextContent('Loading posts');
  });
});
