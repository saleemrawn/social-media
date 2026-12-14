import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, test } from 'vitest';
import { renderRoute } from '@/test/renderRoute';
import { apiError, server } from '@/test/server';

const TOKEN = 'reset-token-abc';
const INVALID_LINK = 'This reset link is invalid or has expired.';

async function fillAndSubmit(newPassword: string, confirmPassword: string) {
  if (newPassword) await userEvent.type(screen.getByLabelText('New password'), newPassword);
  if (confirmPassword) {
    await userEvent.type(screen.getByLabelText('Confirm new password'), confirmPassword);
  }
  await userEvent.click(screen.getByRole('button', { name: 'Reset password' }));
}

async function renderResetPassword(path = `/reset-password?token=${TOKEN}`) {
  const result = renderRoute(path);
  await screen.findByRole('heading', { level: 1, name: 'Choose a new password' });
  return result;
}

describe('ResetPasswordPage', () => {
  test('removes the token from the address bar', async () => {
    const { router } = await renderResetPassword();

    expect(router.state.location.pathname).toBe('/reset-password');
    expect(router.state.location.search).toBe('');
    expect(screen.getByRole('button', { name: 'Reset password' })).toBeInTheDocument();
  });

  test('resets the password and sends the user to log in', async () => {
    let body: unknown;
    server.use(
      http.post('/api/auth/reset-password', async ({ request }) => {
        body = await request.json();
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const { router } = await renderResetPassword();

    await fillAndSubmit('New-password1', 'New-password1');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Log in to Odin' }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/login');
    expect(await screen.findByText('Password reset — log in with your new password')).toBeVisible();
    expect(body).toEqual({ token: TOKEN, newPassword: 'New-password1' });
  });

  test('checks the new password and its confirmation before sending anything', async () => {
    let calls = 0;
    server.use(
      http.post('/api/auth/reset-password', () => {
        calls += 1;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    await renderResetPassword();

    await fillAndSubmit('short', 'shorter');

    expect(screen.getByLabelText('New password')).toHaveAccessibleDescription(
      /at least 8 characters/,
    );
    expect(screen.getByLabelText('Confirm new password')).toHaveAccessibleDescription(
      "Passwords don't match",
    );
    expect(screen.getByLabelText('New password')).toHaveFocus();
    expect(calls).toBe(0);
  });

  test('explains a link without a token and offers a new one', async () => {
    const { router } = await renderResetPassword('/reset-password');

    expect(screen.getByRole('alert')).toHaveTextContent(INVALID_LINK);
    expect(screen.queryByLabelText('New password')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('link', { name: 'Request a new link' }));
    expect(router.state.location.pathname).toBe('/forgot-password');
  });

  test('explains a used or expired token and offers a new one', async () => {
    server.use(
      http.post('/api/auth/reset-password', () =>
        apiError(400, 'INVALID_RESET_TOKEN', 'Invalid or expired reset link'),
      ),
    );
    await renderResetPassword();

    await fillAndSubmit('New-password1', 'New-password1');

    expect(await screen.findByRole('alert')).toHaveTextContent(INVALID_LINK);
    expect(screen.queryByLabelText('New password')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Request a new link' })).toBeInTheDocument();
  });

  test('maps server validation errors onto the fields', async () => {
    server.use(
      http.post('/api/auth/reset-password', () =>
        apiError(400, 'VALIDATION_ERROR', 'Invalid input', {
          details: [{ field: 'newPassword', message: 'Password is too long' }],
        }),
      ),
    );
    await renderResetPassword();

    await fillAndSubmit('New-password1', 'New-password1');

    expect(await screen.findByText('Password is too long')).toBeInTheDocument();
    expect(screen.getByLabelText('New password')).toHaveAttribute('aria-invalid', 'true');
  });

  test('links back to the login page', async () => {
    const { router } = await renderResetPassword();

    await userEvent.click(screen.getByRole('link', { name: 'Back to login' }));

    expect(router.state.location.pathname).toBe('/login');
  });
});
