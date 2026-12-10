import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, test } from 'vitest';
import type { CurrentUser } from '@odin/shared';
import { aCurrentUser } from '@/test/fixtures';
import { renderRoute } from '@/test/renderRoute';
import { apiError, server } from '@/test/server';

const UNVERIFIED = aCurrentUser({ email: 'alice@example.com', emailVerified: false });

async function renderHomeAs(user: CurrentUser) {
  renderRoute('/', { signedInAs: user });
  await screen.findByRole('heading', { level: 1, name: 'Home' });
}

const banner = () => screen.queryByRole('region', { name: 'Email verification' });

describe('VerifyEmailBanner', () => {
  test('is hidden for a verified user', async () => {
    await renderHomeAs(aCurrentUser({ emailVerified: true }));

    expect(banner()).not.toBeInTheDocument();
  });

  test('asks an unverified user to verify their address', async () => {
    await renderHomeAs(UNVERIFIED);

    expect(banner()).toHaveTextContent('Verify alice@example.com to post and interact.');
    expect(within(banner()!).getByRole('button', { name: 'Resend email' })).toBeEnabled();
  });

  test('resends the verification email', async () => {
    let calls = 0;
    server.use(
      http.post('/api/me/email/verification', () => {
        calls += 1;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    await renderHomeAs(UNVERIFIED);

    await userEvent.click(screen.getByRole('button', { name: 'Resend email' }));

    expect(await screen.findByText('Verification email sent')).toBeVisible();
    expect(calls).toBe(1);
  });

  test('says when to try again after a rate limit', async () => {
    server.use(
      http.post('/api/me/email/verification', () =>
        apiError(429, 'RATE_LIMITED', 'Too many requests', { headers: { 'Retry-After': '120' } }),
      ),
    );
    await renderHomeAs(UNVERIFIED);

    await userEvent.click(screen.getByRole('button', { name: 'Resend email' }));

    expect(await screen.findByText('Slow down — try again in 120 s')).toBeVisible();
    expect(banner()).toBeInTheDocument();
  });

  test('refetches the user and disappears when the address was verified elsewhere', async () => {
    server.use(
      http.post('/api/me/email/verification', () =>
        apiError(409, 'CONFLICT', 'Your email is already verified'),
      ),
      http.get('/api/me', () => HttpResponse.json({ ...UNVERIFIED, emailVerified: true, bio: '' })),
    );
    await renderHomeAs(UNVERIFIED);

    await userEvent.click(screen.getByRole('button', { name: 'Resend email' }));

    expect(await screen.findByText('Your email is already verified')).toBeVisible();
    expect(banner()).not.toBeInTheDocument();
  });
});
