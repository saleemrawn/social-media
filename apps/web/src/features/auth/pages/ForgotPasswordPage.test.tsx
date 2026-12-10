import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, test } from 'vitest';
import type { ForgotPasswordResponse } from '@odin/shared';
import { renderRoute } from '@/test/renderRoute';
import { apiError, server } from '@/test/server';

const GENERIC_MESSAGE = "If an account matches, we've emailed a reset link.";

async function fillAndSubmit(email: string, username: string) {
  if (email) await userEvent.type(screen.getByLabelText('Email'), email);
  if (username) await userEvent.type(screen.getByLabelText('Username'), username);
  await userEvent.click(screen.getByRole('button', { name: 'Send reset link' }));
}

async function renderForgotPassword() {
  const result = renderRoute('/forgot-password');
  await screen.findByRole('heading', { level: 1, name: 'Forgot your password?' });
  return result;
}

describe('ForgotPasswordPage', () => {
  test('requests a reset link and shows the generic answer', async () => {
    let body: unknown;
    server.use(
      http.post('/api/auth/forgot-password', async ({ request }) => {
        body = await request.json();
        const response: ForgotPasswordResponse = { message: GENERIC_MESSAGE };
        return HttpResponse.json(response);
      }),
    );
    await renderForgotPassword();

    await fillAndSubmit('alice@example.com', 'alice');

    expect(await screen.findByRole('status')).toHaveTextContent(GENERIC_MESSAGE);
    expect(screen.queryByRole('button', { name: 'Send reset link' })).not.toBeInTheDocument();
    expect(body).toEqual({ email: 'alice@example.com', username: 'alice' });
  });

  test('requires both fields before sending anything', async () => {
    let calls = 0;
    server.use(
      http.post('/api/auth/forgot-password', () => {
        calls += 1;
        return HttpResponse.json({ message: GENERIC_MESSAGE });
      }),
    );
    await renderForgotPassword();

    await fillAndSubmit('', ' ');

    expect(screen.getByLabelText('Email')).toHaveAccessibleDescription('Email is required');
    expect(screen.getByLabelText('Username')).toHaveAccessibleDescription('Username is required');
    expect(screen.getByLabelText('Email')).toHaveFocus();
    expect(calls).toBe(0);
  });

  test('shows a rate limit as a toast and keeps the form', async () => {
    server.use(
      http.post('/api/auth/forgot-password', () =>
        apiError(429, 'RATE_LIMITED', 'Too many requests', { headers: { 'Retry-After': '120' } }),
      ),
    );
    await renderForgotPassword();

    await fillAndSubmit('alice@example.com', 'alice');

    expect(await screen.findByText('Slow down — try again in 120 s')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Send reset link' })).toBeInTheDocument();
  });

  test('links back to the login page, before and after sending', async () => {
    server.use(
      http.post('/api/auth/forgot-password', () => HttpResponse.json({ message: GENERIC_MESSAGE })),
    );
    const { router } = await renderForgotPassword();
    expect(screen.getByRole('link', { name: 'Back to login' })).toBeInTheDocument();

    await fillAndSubmit('alice@example.com', 'alice');
    await screen.findByRole('status');
    await userEvent.click(screen.getByRole('link', { name: 'Back to login' }));

    expect(router.state.location.pathname).toBe('/login');
  });
});
