import { render, screen } from '@testing-library/react';
import { describe, expect, test } from 'vitest';
import { App } from './App';

describe('App', () => {
  test('renders the shell at the current URL with the toast outlet mounted', () => {
    render(<App />);

    expect(screen.getByRole('navigation', { name: 'Main' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Home' })).toBeInTheDocument();
    expect(document.querySelector('section[aria-label^="Notifications"]')).toBeInTheDocument();
  });
});
