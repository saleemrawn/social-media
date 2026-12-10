import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { StrictMode } from 'react';
import { describe, expect, test, vi } from 'vitest';
import { api, getSession, setSession } from '@/shared/api';
import { notify } from '@/shared/ui';
import { aCurrentUser, anAuthResponse } from '@/test/fixtures';
import { apiError, mockSignedIn, server } from '@/test/server';
import { AuthProvider } from './AuthProvider';
import { useAuth } from './useAuth';

vi.mock('@/shared/ui/toast', () => ({
  notify: { fromApiError: vi.fn(), error: vi.fn(), success: vi.fn() },
}));

function Probe() {
  const { status, user, login, logout, refreshCurrentUser } = useAuth();
  return (
    <>
      <p>status: {status}</p>
      <p>user: {user?.username ?? 'none'}</p>
      <p>verified: {String(user?.emailVerified ?? false)}</p>
      <button type="button" onClick={() => void refreshCurrentUser()}>
        refetch
      </button>
      <button type="button" onClick={() => void login({ identifier: 'bob', password: 'secret12' })}>
        log in
      </button>
      <button type="button" onClick={() => void logout()}>
        log out
      </button>
    </>
  );
}

function renderProvider() {
  return render(
    <AuthProvider>
      <Probe />
    </AuthProvider>,
  );
}

describe('AuthProvider bootstrap', () => {
  test('restores the session from the refresh cookie', async () => {
    mockSignedIn(anAuthResponse());

    renderProvider();

    expect(screen.getByText('status: loading')).toBeInTheDocument();
    expect(await screen.findByText('status: authenticated')).toBeInTheDocument();
    expect(screen.getByText('user: alice')).toBeInTheDocument();
  });

  test('is anonymous when there is no session to restore', async () => {
    renderProvider();

    expect(await screen.findByText('status: anonymous')).toBeInTheDocument();
    expect(notify.fromApiError).not.toHaveBeenCalled();
  });

  test('is anonymous and shows the error when the server cannot be reached', async () => {
    server.use(http.post('/api/auth/refresh', () => HttpResponse.error()));

    renderProvider();

    expect(await screen.findByText('status: anonymous')).toBeInTheDocument();
    expect(notify.fromApiError).toHaveBeenCalledOnce();
  });

  test('sends a single refresh under StrictMode, so rotation never sees a reused token', async () => {
    let calls = 0;
    server.use(
      http.post('/api/auth/refresh', () => {
        calls += 1;
        return HttpResponse.json(anAuthResponse());
      }),
    );

    render(
      <StrictMode>
        <AuthProvider>
          <Probe />
        </AuthProvider>
      </StrictMode>,
    );

    expect(await screen.findByText('status: authenticated')).toBeInTheDocument();
    expect(calls).toBe(1);
  });
});

describe('AuthProvider actions', () => {
  test('login stores the session it gets back', async () => {
    const bob = anAuthResponse({ user: aCurrentUser({ username: 'bob' }) });
    server.use(http.post('/api/auth/login', () => HttpResponse.json(bob)));
    renderProvider();
    await screen.findByText('status: anonymous');

    await userEvent.click(screen.getByRole('button', { name: 'log in' }));

    expect(await screen.findByText('user: bob')).toBeInTheDocument();
    expect(getSession()).toEqual(bob);
  });

  test('logout ends the session', async () => {
    mockSignedIn(anAuthResponse());
    server.use(http.post('/api/auth/logout', () => new HttpResponse(null, { status: 204 })));
    renderProvider();
    await screen.findByText('status: authenticated');

    await userEvent.click(screen.getByRole('button', { name: 'log out' }));

    expect(await screen.findByText('status: anonymous')).toBeInTheDocument();
    expect(getSession()).toBeNull();
  });

  test('logout still signs out locally when the request fails, and says so', async () => {
    mockSignedIn(anAuthResponse());
    server.use(http.post('/api/auth/logout', () => HttpResponse.error()));
    renderProvider();
    await screen.findByText('status: authenticated');

    await userEvent.click(screen.getByRole('button', { name: 'log out' }));

    expect(await screen.findByText('status: anonymous')).toBeInTheDocument();
    expect(notify.fromApiError).toHaveBeenCalledOnce();
  });

  test('follows the session store, so a failed refresh mid-session signs the user out', async () => {
    mockSignedIn(anAuthResponse());
    renderProvider();
    await screen.findByText('status: authenticated');
    server.use(
      http.get('/api/feed', () => apiError(401, 'UNAUTHORIZED', 'Expired')),
      http.post('/api/auth/refresh', () => apiError(401, 'UNAUTHORIZED', 'Revoked')),
    );

    await api.get('/feed').catch(() => undefined);

    expect(await screen.findByText('status: anonymous')).toBeInTheDocument();
  });

  test('refreshCurrentUser refetches the user and keeps the access token', async () => {
    const session = anAuthResponse({ user: aCurrentUser({ emailVerified: false }) });
    mockSignedIn(session);
    server.use(
      http.get('/api/me', () =>
        HttpResponse.json({ ...aCurrentUser({ emailVerified: true }), bio: 'Down the hole' }),
      ),
    );
    renderProvider();
    await screen.findByText('verified: false');

    await userEvent.click(screen.getByRole('button', { name: 'refetch' }));

    expect(await screen.findByText('verified: true')).toBeInTheDocument();
    expect(getSession()).toEqual({
      accessToken: session.accessToken,
      user: aCurrentUser({ emailVerified: true }),
    });
  });

  test('picks up a session set elsewhere, e.g. after a password change', async () => {
    renderProvider();
    await screen.findByText('status: anonymous');

    setSession(anAuthResponse({ user: aCurrentUser({ username: 'carol' }) }));

    expect(await screen.findByText('user: carol')).toBeInTheDocument();
  });
});

describe('useAuth', () => {
  test('throws outside an AuthProvider', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    expect(() => render(<Probe />)).toThrow(/AuthProvider/);
  });
});
