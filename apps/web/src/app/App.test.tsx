import { render, screen } from '@testing-library/react';
import { describe, expect, test } from 'vitest';
import { aCurrentUser, anAuthResponse } from '@/test/fixtures';
import { mockSignedIn } from '@/test/server';
import { App } from './App';

describe('App', () => {
  test('restores the session and renders the shell with the toast outlet mounted', async () => {
    mockSignedIn(anAuthResponse({ user: aCurrentUser() }));

    render(<App />);

    expect(await screen.findByRole('navigation', { name: 'Main' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Home' })).toBeInTheDocument();
    expect(document.querySelector('section[aria-label^="Notifications"]')).toBeInTheDocument();
  });
});
