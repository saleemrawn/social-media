import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import type { InitialEntry } from 'react-router';
import { describe, expect, test } from 'vitest';
import { SAME_PASSWORD_MESSAGE } from '@odin/shared';
import { aCurrentUser, anAuthResponse } from '@/test/fixtures';
import { renderRoute } from '@/test/renderRoute';
import { apiError, server } from '@/test/server';

interface Entries {
  email?: string;
  currentPassword?: string;
  newPassword?: string;
  confirmPassword?: string;
}

async function fillAndSubmit({ email, currentPassword, newPassword, confirmPassword }: Entries) {
  if (email) await userEvent.type(screen.getByLabelText('Email'), email);
  if (currentPassword) {
    await userEvent.type(screen.getByLabelText('Current password'), currentPassword);
  }
  if (newPassword) await userEvent.type(screen.getByLabelText('New password'), newPassword);
  if (confirmPassword) {
    await userEvent.type(screen.getByLabelText('Confirm new password'), confirmPassword);
  }
  await userEvent.click(screen.getByRole('button', { name: 'Reactivate account' }));
}

const VALID_ENTRIES: Entries = {
  email: 'alice@example.com',
  currentPassword: 'Old-password1',
  newPassword: 'New-password1',
  confirmPassword: 'New-password1',
};

async function renderReactivate(path: InitialEntry = '/reactivate') {
  const result = renderRoute(path);
  await screen.findByRole('heading', { level: 1, name: 'Reactivate your account' });
  return result;
}

describe('ReactivatePage', () => {
  test('reactivates the account, signs in and lands on the home page', async () => {
    let body: unknown;
    server.use(
      http.post('/api/auth/reactivate', async ({ request }) => {
        body = await request.json();
        return HttpResponse.json(anAuthResponse());
      }),
    );
    const { router } = await renderReactivate();

    await fillAndSubmit(VALID_ENTRIES);

    expect(await screen.findByRole('heading', { level: 1, name: 'Home' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/');
    expect(await screen.findByText('Welcome back — your account is reactivated')).toBeVisible();
    expect(body).toEqual({
      email: 'alice@example.com',
      currentPassword: 'Old-password1',
      newPassword: 'New-password1',
    });
  });

  test('prefills the email carried over from the login page', async () => {
    await renderReactivate({ pathname: '/reactivate', state: { email: 'alice@example.com' } });

    expect(screen.getByLabelText('Email')).toHaveValue('alice@example.com');
  });

  test('ignores a prefill that is not a string', async () => {
    await renderReactivate({ pathname: '/reactivate', state: { email: 42 } });

    expect(screen.getByLabelText('Email')).toHaveValue('');
  });

  test('returns to the page the user first asked for', async () => {
    server.use(http.post('/api/auth/reactivate', () => HttpResponse.json(anAuthResponse())));
    const { router } = await renderReactivate({
      pathname: '/reactivate',
      state: { from: '/notifications' },
    });

    await fillAndSubmit(VALID_ENTRIES);

    await screen.findByRole('heading', { level: 1, name: 'Notifications' });
    expect(router.state.location.pathname).toBe('/notifications');
  });

  test('requires every field before sending anything', async () => {
    let calls = 0;
    server.use(
      http.post('/api/auth/reactivate', () => {
        calls += 1;
        return HttpResponse.json(anAuthResponse());
      }),
    );
    await renderReactivate();

    await fillAndSubmit({});

    expect(screen.getByLabelText('Email')).toHaveAccessibleDescription('Email is required');
    expect(screen.getByLabelText('Current password')).toHaveAccessibleDescription(
      'Current password is required',
    );
    expect(screen.getByLabelText('New password')).toHaveAccessibleDescription(
      'Password is required',
    );
    expect(screen.getByLabelText('Confirm new password')).toHaveAccessibleDescription(
      'Confirm your new password',
    );
    expect(screen.getByLabelText('Email')).toHaveFocus();
    expect(calls).toBe(0);
  });

  test('rejects a new password equal to the current one, or a confirmation that differs', async () => {
    let calls = 0;
    server.use(
      http.post('/api/auth/reactivate', () => {
        calls += 1;
        return HttpResponse.json(anAuthResponse());
      }),
    );
    await renderReactivate();

    await fillAndSubmit({
      email: 'alice@example.com',
      currentPassword: 'Same-password1',
      newPassword: 'Same-password1',
      confirmPassword: 'other-password',
    });

    expect(screen.getByLabelText('New password')).toHaveAccessibleDescription(
      SAME_PASSWORD_MESSAGE,
    );
    expect(screen.getByLabelText('Confirm new password')).toHaveAccessibleDescription(
      "Passwords don't match",
    );
    expect(screen.getByLabelText('New password')).toHaveFocus();
    expect(calls).toBe(0);
  });

  test('shows wrong credentials inline with the generic message', async () => {
    server.use(
      http.post('/api/auth/reactivate', () => apiError(401, 'UNAUTHORIZED', 'Invalid credentials')),
    );
    await renderReactivate();

    await fillAndSubmit(VALID_ENTRIES);

    expect(await screen.findByRole('alert')).toHaveTextContent('Incorrect email or password');
    expect(screen.getByLabelText('Email')).toHaveValue('alice@example.com');
  });

  test('maps server validation errors onto the fields', async () => {
    server.use(
      http.post('/api/auth/reactivate', () =>
        apiError(400, 'VALIDATION_ERROR', 'Invalid input', {
          details: [{ field: 'newPassword', message: 'Password is too long' }],
        }),
      ),
    );
    await renderReactivate();

    await fillAndSubmit(VALID_ENTRIES);

    expect(await screen.findByText('Password is too long')).toBeInTheDocument();
    expect(screen.getByLabelText('New password')).toHaveAttribute('aria-invalid', 'true');
  });

  test('links back to the login page', async () => {
    const { router } = await renderReactivate();

    await userEvent.click(screen.getByRole('link', { name: 'Back to login' }));

    expect(router.state.location.pathname).toBe('/login');
  });

  test('sends a signed-in user home', async () => {
    const { router } = renderRoute('/reactivate', { signedInAs: aCurrentUser() });

    expect(await screen.findByRole('heading', { level: 1, name: 'Home' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/');
  });
});
