import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, test } from 'vitest';
import { aCurrentUser, anAuthResponse } from '@/test/fixtures';
import { renderRoute } from '@/test/renderRoute';
import { apiError, server } from '@/test/server';

async function fillAndSubmit(identifier: string, password: string) {
  if (identifier) await userEvent.type(screen.getByLabelText('Email or username'), identifier);
  if (password) await userEvent.type(screen.getByLabelText('Password'), password);
  await userEvent.click(screen.getByRole('button', { name: 'Log in' }));
}

async function renderLogin(path = '/login') {
  const result = renderRoute(path);
  await screen.findByRole('heading', { level: 1, name: 'Log in to Odin' });
  return result;
}

describe('LoginPage', () => {
  test('logs in and lands on the home page', async () => {
    let body: unknown;
    server.use(
      http.post('/api/auth/login', async ({ request }) => {
        body = await request.json();
        return HttpResponse.json(anAuthResponse());
      }),
    );
    const { router } = await renderLogin();

    await fillAndSubmit('alice', 'password123');

    expect(await screen.findByRole('heading', { level: 1, name: 'Home' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/');
    expect(body).toEqual({ identifier: 'alice', password: 'password123' });
  });

  test('returns to the page the user first asked for', async () => {
    server.use(http.post('/api/auth/login', () => HttpResponse.json(anAuthResponse())));
    const { router } = renderRoute('/notifications?tab=all');
    await screen.findByRole('heading', { level: 1, name: 'Log in to Odin' });

    await fillAndSubmit('alice', 'password123');

    await screen.findByRole('heading', { level: 1, name: 'Notifications' });
    expect(router.state.location.search).toBe('?tab=all');
  });

  test('requires both fields before sending anything', async () => {
    let calls = 0;
    server.use(
      http.post('/api/auth/login', () => {
        calls += 1;
        return HttpResponse.json(anAuthResponse());
      }),
    );
    await renderLogin();

    await fillAndSubmit('', '');

    expect(screen.getByLabelText('Email or username')).toHaveAccessibleDescription(
      'Email or username is required',
    );
    expect(screen.getByLabelText('Password')).toHaveAccessibleDescription('Password is required');
    expect(screen.getByLabelText('Email or username')).toHaveFocus();
    expect(calls).toBe(0);
  });

  test('shows wrong credentials inline and keeps what was typed', async () => {
    server.use(
      http.post('/api/auth/login', () => apiError(401, 'UNAUTHORIZED', 'Invalid credentials')),
    );
    await renderLogin();

    await fillAndSubmit('alice', 'wrong-password');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Incorrect email/username or password',
    );
    expect(screen.getByLabelText('Email or username')).toHaveValue('alice');
  });

  test('sends a deactivated account to /reactivate with the email prefilled', async () => {
    server.use(
      http.post('/api/auth/login', () => apiError(403, 'ACCOUNT_DEACTIVATED', 'Deactivated')),
    );
    const { router } = await renderLogin();

    await fillAndSubmit(' alice@example.com ', 'password123');

    await screen.findByRole('heading', { level: 1, name: 'Reactivate your account' });
    expect(router.state.location.pathname).toBe('/reactivate');
    expect(screen.getByLabelText('Email')).toHaveValue('alice@example.com');
    expect(screen.getByLabelText('Current password')).toHaveValue('');
  });

  test('leaves the email empty on /reactivate after a username login', async () => {
    server.use(
      http.post('/api/auth/login', () => apiError(403, 'ACCOUNT_DEACTIVATED', 'Deactivated')),
    );
    await renderLogin();

    await fillAndSubmit('alice', 'password123');

    await screen.findByRole('heading', { level: 1, name: 'Reactivate your account' });
    expect(screen.getByLabelText('Email')).toHaveValue('');
  });

  test('keeps where the user was headed when sending them to /reactivate', async () => {
    server.use(
      http.post('/api/auth/login', () => apiError(403, 'ACCOUNT_DEACTIVATED', 'Deactivated')),
    );
    const { router } = renderRoute('/notifications');
    await screen.findByRole('heading', { level: 1, name: 'Log in to Odin' });

    await fillAndSubmit('alice@example.com', 'password123');

    await screen.findByRole('heading', { level: 1, name: 'Reactivate your account' });
    expect(router.state.location.state).toEqual({
      from: '/notifications',
      email: 'alice@example.com',
    });
  });

  test('maps server validation errors onto the fields', async () => {
    server.use(
      http.post('/api/auth/login', () =>
        apiError(400, 'VALIDATION_ERROR', 'Invalid input', {
          details: [{ field: 'identifier', message: 'Username or email is too long' }],
        }),
      ),
    );
    await renderLogin();

    await fillAndSubmit('alice', 'password123');

    expect(await screen.findByText('Username or email is too long')).toBeInTheDocument();
    expect(screen.getByLabelText('Email or username')).toHaveAttribute('aria-invalid', 'true');
  });

  test('shows a rate limit as a toast', async () => {
    server.use(
      http.post('/api/auth/login', () =>
        apiError(429, 'RATE_LIMITED', 'Too many requests', { headers: { 'Retry-After': '60' } }),
      ),
    );
    await renderLogin();

    await fillAndSubmit('alice', 'password123');

    expect(await screen.findByText('Slow down — try again in 60 s')).toBeInTheDocument();
  });

  test('links to the register page', async () => {
    const { router } = await renderLogin();

    await userEvent.click(screen.getByRole('link', { name: 'Create an account' }));

    expect(router.state.location.pathname).toBe('/register');
  });

  test('links to the forgot-password page', async () => {
    const { router } = await renderLogin();

    await userEvent.click(screen.getByRole('link', { name: 'Forgot password?' }));

    expect(router.state.location.pathname).toBe('/forgot-password');
  });

  test('sends a signed-in user home', async () => {
    const { router } = renderRoute('/login', { signedInAs: aCurrentUser() });

    expect(await screen.findByRole('heading', { level: 1, name: 'Home' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/');
  });
});
