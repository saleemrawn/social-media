import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import type { HttpResponseResolver } from 'msw';
import { describe, expect, test } from 'vitest';
import { setSession } from '@/shared/api';
import { aCurrentUser, anAuthResponse } from '@/test/fixtures';
import { renderRoute } from '@/test/renderRoute';
import type { RenderRouteOptions } from '@/test/renderRoute';
import { apiError, server } from '@/test/server';

const TOKEN = 'verification-token-abc';
const INVALID_LINK = 'This verification link is invalid or has expired.';
const UNVERIFIED = aCurrentUser({ emailVerified: false });

/** Answers POST /auth/verify-email with `resolver` and records each request body. */
function mockVerify(resolver: HttpResponseResolver) {
  const bodies: unknown[] = [];
  server.use(
    http.post('/api/auth/verify-email', async (info) => {
      bodies.push(await info.request.clone().json());
      return resolver(info);
    }),
  );
  return bodies;
}

const verified = () => new HttpResponse(null, { status: 204 });
const invalidToken = () => apiError(400, 'INVALID_VERIFICATION_TOKEN', 'Invalid or expired link');

function renderVerify(options: RenderRouteOptions = {}, path = `/verify-email?token=${TOKEN}`) {
  return renderRoute(path, options);
}

describe('VerifyEmailPage', () => {
  test('removes the token from the address bar', async () => {
    mockVerify(invalidToken);
    const { router } = renderVerify();

    expect(await screen.findByText(INVALID_LINK)).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/verify-email');
    expect(router.state.location.search).toBe('');
  });

  test('verifies a signed-out visitor and sends them to log in', async () => {
    const bodies = mockVerify(verified);
    const { router } = renderVerify();

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Log in to Odin' }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/login');
    expect(await screen.findByText('Email verified')).toBeVisible();
    expect(bodies).toEqual([{ token: TOKEN }]);
  });

  test('verifies a signed-in user, refetches them and goes home without the banner', async () => {
    mockVerify(verified);
    server.use(
      http.get('/api/me', () => HttpResponse.json({ ...UNVERIFIED, emailVerified: true, bio: '' })),
    );
    const { router } = renderVerify({ signedInAs: UNVERIFIED });

    expect(await screen.findByRole('heading', { level: 1, name: 'Home' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/');
    expect(await screen.findByText('Email verified')).toBeVisible();
    expect(screen.queryByRole('region', { name: 'Email verification' })).not.toBeInTheDocument();
  });

  test('still goes home when the refetch fails, and says so', async () => {
    mockVerify(verified);
    server.use(http.get('/api/me', () => HttpResponse.error()));
    const { router } = renderVerify({ signedInAs: UNVERIFIED });

    expect(await screen.findByRole('heading', { level: 1, name: 'Home' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/');
    expect(await screen.findByText("Can't reach the server. Check your connection.")).toBeVisible();
  });

  test('uses the single-use token once under StrictMode, even with a settled session', async () => {
    const bodies = mockVerify(verified);
    server.use(http.get('/api/me', () => HttpResponse.json({ ...UNVERIFIED, bio: '' })));
    // Already signed in (no boot refresh), so StrictMode's double effect run sees a ready page.
    setSession(anAuthResponse({ user: UNVERIFIED }));
    renderVerify({ isStrict: true });

    await screen.findByRole('heading', { level: 1, name: 'Home' });
    expect(bodies).toHaveLength(1);
  });

  test('says the link is invalid when it has no token, without calling the API', async () => {
    renderVerify({}, '/verify-email');

    expect(await screen.findByText(INVALID_LINK)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to login' })).toHaveAttribute('href', '/login');
  });

  test('offers a signed-in, unverified user a new link when the token is rejected', async () => {
    mockVerify(invalidToken);
    server.use(
      http.post('/api/me/email/verification', () => new HttpResponse(null, { status: 204 })),
    );
    renderVerify({ signedInAs: UNVERIFIED });

    expect(await screen.findByText(INVALID_LINK)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to home' })).toHaveAttribute('href', '/');
    await userEvent.click(screen.getByRole('button', { name: 'Resend email' }));
    expect(await screen.findByText('Verification email sent')).toBeVisible();
  });

  test.each([
    ['a signed-out visitor', undefined],
    ['a verified user', aCurrentUser({ emailVerified: true, pendingEmail: null })],
  ])('offers no resend to %s', async (_label, signedInAs) => {
    mockVerify(invalidToken);
    renderVerify({ signedInAs });

    expect(await screen.findByText(INVALID_LINK)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Resend email' })).not.toBeInTheDocument();
  });

  test('offers a resend for a pending address', async () => {
    mockVerify(invalidToken);
    renderVerify({ signedInAs: aCurrentUser({ pendingEmail: 'new@example.com' }) });

    expect(await screen.findByText(INVALID_LINK)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Resend email' })).toBeInTheDocument();
  });

  test('explains when the pending address was taken meanwhile', async () => {
    mockVerify(() =>
      apiError(409, 'CONFLICT', 'That email address is now used by another account'),
    );
    renderVerify();

    expect(
      await screen.findByText('That email address is now used by another account'),
    ).toBeInTheDocument();
  });

  test('offers to try again after another failure, with the same token', async () => {
    let attempts = 0;
    const bodies = mockVerify(() => {
      attempts += 1;
      return attempts === 1 ? apiError(500, 'INTERNAL_ERROR', 'Something broke') : verified();
    });
    const { router } = renderVerify();

    expect(await screen.findByText("We couldn't verify your email.")).toBeInTheDocument();
    expect(await screen.findByText('Something broke')).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));

    await screen.findByRole('heading', { level: 1, name: 'Log in to Odin' });
    expect(router.state.location.pathname).toBe('/login');
    expect(bodies).toEqual([{ token: TOKEN }, { token: TOKEN }]);
  });
});
