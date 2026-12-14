import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, test } from 'vitest';
import { PASSWORD_HINT, PASSWORD_RULES_MESSAGE } from '@odin/shared';
import { aCurrentUser, anAuthResponse } from '@/test/fixtures';
import { renderRoute } from '@/test/renderRoute';
import { apiError, server } from '@/test/server';

const VALID = {
  username: 'newbie',
  displayName: 'New Person',
  email: 'new@example.com',
  password: 'Password123!',
};

async function fill(values: Partial<typeof VALID>) {
  const labels: Record<keyof typeof VALID, string> = {
    username: 'Username',
    displayName: 'Display name',
    email: 'Email',
    password: 'Password',
  };
  for (const [field, value] of Object.entries(values)) {
    if (value)
      await userEvent.type(screen.getByLabelText(labels[field as keyof typeof VALID]), value);
  }
}

async function renderRegister() {
  const result = renderRoute('/register');
  await screen.findByRole('heading', { level: 1, name: 'Create your account' });
  return result;
}

const submit = () => userEvent.click(screen.getByRole('button', { name: 'Create account' }));

describe('RegisterPage', () => {
  test('creates the account and lands on the home page', async () => {
    let body: unknown;
    server.use(
      http.post('/api/auth/register', async ({ request }) => {
        body = await request.json();
        return HttpResponse.json(anAuthResponse({ user: aCurrentUser({ username: 'newbie' }) }), {
          status: 201,
        });
      }),
    );
    const { router } = await renderRegister();

    await fill(VALID);
    await submit();

    expect(await screen.findByRole('heading', { level: 1, name: 'Home' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/');
    expect(body).toEqual(VALID);
  });

  test('checks every field with the shared rules before sending anything', async () => {
    let calls = 0;
    server.use(
      http.post('/api/auth/register', () => {
        calls += 1;
        return HttpResponse.json(anAuthResponse());
      }),
    );
    await renderRegister();

    await fill({ username: 'settings', email: 'not-an-email', password: 'short' });
    await submit();

    expect(screen.getByLabelText('Username')).toHaveAccessibleDescription(
      'That username is not available',
    );
    expect(screen.getByLabelText('Display name')).toHaveAccessibleDescription(
      'Display name is required',
    );
    expect(screen.getByLabelText('Email')).toHaveAccessibleDescription(
      'Enter a valid email address',
    );
    expect(screen.getByLabelText('Password')).toHaveAccessibleDescription(
      'Password must be at least 8 characters',
    );
    expect(screen.getByLabelText('Username')).toHaveFocus();
    expect(calls).toBe(0);
  });

  test('refuses a password without every character class, under a hint that gives the rules', async () => {
    let calls = 0;
    server.use(
      http.post('/api/auth/register', () => {
        calls += 1;
        return HttpResponse.json(anAuthResponse());
      }),
    );
    await renderRegister();
    expect(screen.getByLabelText('Password')).toHaveAccessibleDescription(PASSWORD_HINT);

    await fill({ ...VALID, password: 'password123' });
    await submit();

    expect(screen.getByLabelText('Password')).toHaveAccessibleDescription(PASSWORD_RULES_MESSAGE);
    expect(screen.getByLabelText('Password')).toHaveFocus();
    expect(calls).toBe(0);
  });

  test('clears a field error once the field is edited', async () => {
    await renderRegister();
    await submit();
    expect(screen.getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true');

    await userEvent.type(screen.getByLabelText('Email'), 'a');

    expect(screen.getByLabelText('Email')).not.toHaveAttribute('aria-invalid');
  });

  test('shows a taken username or email next to its field', async () => {
    server.use(
      http.post('/api/auth/register', () =>
        apiError(409, 'CONFLICT', 'That username or email is already in use', {
          details: [
            { field: 'username', message: 'That username is taken' },
            { field: 'email', message: 'That email is already registered' },
          ],
        }),
      ),
    );
    await renderRegister();

    await fill(VALID);
    await submit();

    expect(await screen.findByText('That username is taken')).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toHaveAccessibleDescription(
      'That email is already registered',
    );
  });

  test('shows other failures as a toast', async () => {
    server.use(
      http.post('/api/auth/register', () =>
        apiError(429, 'RATE_LIMITED', 'Too many requests', { headers: { 'Retry-After': '5' } }),
      ),
    );
    await renderRegister();

    await fill(VALID);
    await submit();

    expect(await screen.findByText('Slow down — try again in 5 s')).toBeInTheDocument();
  });

  test('links to the login page', async () => {
    const { router } = await renderRegister();

    await userEvent.click(screen.getByRole('link', { name: 'Log in' }));

    expect(router.state.location.pathname).toBe('/login');
  });
});
