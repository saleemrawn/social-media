import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { anAuthResponse } from '@/test/fixtures';
import { apiError, server } from '@/test/server';
import { api, refreshSession } from './client';
import { ApiError, NetworkError } from './errors';
import { getSession, setSession } from './session';

const OLD = anAuthResponse({ accessToken: 'old-token' });
const NEW = anAuthResponse({ accessToken: 'new-token' });

/** Answers 401 to the stale token and `{ ok: true }` to the current one, recording each token. */
function protectedEndpoint(seen: (string | null)[] = []) {
  server.use(
    http.get('/api/thing', ({ request }) => {
      const auth = request.headers.get('authorization');
      seen.push(auth);
      return auth === `Bearer ${NEW.accessToken}`
        ? HttpResponse.json({ ok: true })
        : apiError(401, 'UNAUTHORIZED', 'Token expired');
    }),
  );
  return seen;
}

/** A refresh endpoint that returns NEW, counting calls. */
function refreshEndpoint() {
  const calls = { count: 0 };
  server.use(
    http.post('/api/auth/refresh', () => {
      calls.count += 1;
      return HttpResponse.json(NEW);
    }),
  );
  return calls;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('api requests', () => {
  test('sends JSON with the bearer token and returns the parsed body', async () => {
    setSession(OLD);
    server.use(
      http.post('/api/echo', async ({ request }) =>
        HttpResponse.json({
          auth: request.headers.get('authorization'),
          type: request.headers.get('content-type'),
          body: await request.json(),
        }),
      ),
    );

    const result = await api.post('/echo', { content: 'hi' });

    expect(result).toEqual({
      auth: 'Bearer old-token',
      type: 'application/json',
      body: { content: 'hi' },
    });
  });

  test('sends a FormData body as multipart, leaving the content type to fetch', async () => {
    setSession(OLD);
    server.use(
      // Node's multipart parser can't build files under jsdom (test/multipart.ts), so read the text.
      http.put('/api/upload', async ({ request }) =>
        HttpResponse.json({
          type: request.headers.get('content-type'),
          body: await request.text(),
        }),
      ),
    );
    const body = new FormData();
    body.append('avatar', new File(['image-bytes'], 'me.png', { type: 'image/png' }));

    const result = await api.put<{ type: string; body: string }>('/upload', body);

    expect(result.type).toMatch(/^multipart\/form-data; boundary=/);
    expect(result.body).toContain('name="avatar"; filename="me.png"');
    expect(result.body).toContain('image-bytes');
  });

  test('sends no Authorization header while signed out', async () => {
    server.use(
      http.get('/api/open', ({ request }) =>
        HttpResponse.json(request.headers.has('authorization')),
      ),
    );

    expect(await api.get('/open')).toBe(false);
  });

  test('resolves to undefined for a 204', async () => {
    server.use(http.delete('/api/thing', () => new HttpResponse(null, { status: 204 })));

    expect(await api.delete('/thing')).toBeUndefined();
  });

  test.each(['patch', 'put'] as const)('supports %s', async (method) => {
    server.use(
      http[method]('/api/thing', async ({ request }) => HttpResponse.json(await request.json())),
    );

    expect(await api[method]('/thing', { a: 1 })).toEqual({ a: 1 });
  });

  test('throws an ApiError built from the error envelope', async () => {
    server.use(
      http.get('/api/thing', () =>
        apiError(429, 'RATE_LIMITED', 'Too many requests', { headers: { 'Retry-After': '30' } }),
      ),
    );

    const error = await api.get('/thing').catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 429, code: 'RATE_LIMITED', retryAfterSeconds: 30 });
  });

  test('throws a NetworkError when the request never gets a response', async () => {
    server.use(http.get('/api/thing', () => HttpResponse.error()));

    await expect(api.get('/thing')).rejects.toBeInstanceOf(NetworkError);
  });

  test('rethrows an abort as is', async () => {
    const controller = new AbortController();
    controller.abort();
    server.use(http.get('/api/thing', () => HttpResponse.json({})));

    await expect(api.get('/thing', { signal: controller.signal })).rejects.toHaveProperty(
      'name',
      'AbortError',
    );
  });
});

describe('refresh and retry on 401', () => {
  test('refreshes once and retries the request with the new token', async () => {
    setSession(OLD);
    const seen = protectedEndpoint();
    const refresh = refreshEndpoint();

    expect(await api.get('/thing')).toEqual({ ok: true });

    expect(refresh.count).toBe(1);
    expect(seen).toEqual(['Bearer old-token', 'Bearer new-token']);
    expect(getSession()).toEqual(NEW);
  });

  test('shares one refresh between concurrent 401s', async () => {
    setSession(OLD);
    protectedEndpoint();
    const refresh = refreshEndpoint();

    const results = await Promise.all([api.get('/thing'), api.get('/thing'), api.get('/thing')]);

    expect(results).toEqual([{ ok: true }, { ok: true }, { ok: true }]);
    expect(refresh.count).toBe(1);
  });

  test('retries with a token refreshed meanwhile, without refreshing again', async () => {
    setSession(OLD);
    const refresh = refreshEndpoint();
    server.use(
      http.get('/api/thing', ({ request }) => {
        if (request.headers.get('authorization') === `Bearer ${NEW.accessToken}`) {
          return HttpResponse.json({ ok: true });
        }
        setSession(NEW); // another request's refresh lands while this one is in flight
        return apiError(401, 'UNAUTHORIZED', 'Token expired');
      }),
    );

    expect(await api.get('/thing')).toEqual({ ok: true });
    expect(refresh.count).toBe(0);
  });

  test('signs out and throws the 401 when the refresh fails', async () => {
    setSession(OLD);
    protectedEndpoint();

    const error = await api.get('/thing').catch((e: unknown) => e);

    expect(error).toMatchObject({ status: 401, code: 'UNAUTHORIZED' });
    expect(getSession()).toBeNull();
  });

  test('signs out when the retried request is refused again, without a second refresh', async () => {
    setSession(OLD);
    const refresh = refreshEndpoint();
    server.use(http.get('/api/thing', () => apiError(401, 'UNAUTHORIZED', 'Nope')));

    await expect(api.get('/thing')).rejects.toMatchObject({ status: 401 });

    expect(refresh.count).toBe(1);
    expect(getSession()).toBeNull();
  });

  test('never refreshes for a request that opts out', async () => {
    setSession(OLD);
    const refresh = refreshEndpoint();
    server.use(
      http.post('/api/auth/login', () => apiError(401, 'UNAUTHORIZED', 'Bad credentials')),
    );

    await expect(api.post('/auth/login', {}, { retryOnUnauthorized: false })).rejects.toMatchObject(
      { status: 401 },
    );

    expect(refresh.count).toBe(0);
    expect(getSession()).toEqual(OLD);
  });

  test('passes other errors through untouched', async () => {
    setSession(OLD);
    const refresh = refreshEndpoint();
    server.use(http.get('/api/thing', () => apiError(403, 'FORBIDDEN', 'No')));

    await expect(api.get('/thing')).rejects.toMatchObject({ status: 403 });
    expect(refresh.count).toBe(0);
  });
});

describe('refreshSession', () => {
  test('stores and returns the new session', async () => {
    refreshEndpoint();

    expect(await refreshSession()).toEqual(NEW);
    expect(getSession()).toEqual(NEW);
  });

  test('runs one request for overlapping calls, and a new one afterwards', async () => {
    const refresh = refreshEndpoint();

    await Promise.all([refreshSession(), refreshSession()]);
    await refreshSession();

    expect(refresh.count).toBe(2);
  });

  test('keeps the session when the refresh fails for another reason than 401', async () => {
    setSession(OLD);
    server.use(http.post('/api/auth/refresh', () => apiError(500, 'INTERNAL_ERROR', 'Down')));

    await expect(refreshSession()).rejects.toMatchObject({ status: 500 });
    expect(getSession()).toEqual(OLD);
  });

  test('holds a cross-tab lock while refreshing when the browser has Web Locks', async () => {
    const request = vi.fn((_name: string, callback: () => Promise<unknown>) => callback());
    vi.stubGlobal('navigator', { ...navigator, locks: { request } });
    refreshEndpoint();

    expect(await refreshSession()).toEqual(NEW);
    expect(request).toHaveBeenCalledWith('odin:refresh', expect.any(Function));
  });
});

/** A `navigator.locks` that really queues: one holder per name at a time, waiters in order. */
function stubWebLocks() {
  const tails = new Map<string, Promise<unknown>>();
  const request = vi.fn((name: string, callback: () => Promise<unknown>) => {
    const run = (tails.get(name) ?? Promise.resolve()).then(callback);
    tails.set(
      name,
      run.catch(() => {}),
    );
    return run;
  });
  vi.stubGlobal('navigator', { ...navigator, locks: { request } });
  return request;
}

/** A promise to settle by hand. */
function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

describe('requests that hold the refresh lock', () => {
  test('keep a refresh started meanwhile waiting until their response is in', async () => {
    setSession(OLD);
    stubWebLocks();
    const events: string[] = [];
    const received = deferred();
    server.use(
      http.post('/api/auth/refresh', () => {
        events.push('refresh');
        return HttpResponse.json(NEW);
      }),
      http.patch('/api/me/password', async () => {
        received.resolve();
        // Long enough for an unlocked refresh to reach the server first.
        await new Promise((resolve) => setTimeout(resolve, 50));
        events.push('password changed');
        return HttpResponse.json(NEW);
      }),
    );

    const change = api.patch('/me/password', {}, { holdsRefreshLock: true });
    await received.promise;
    await Promise.all([change, refreshSession()]);

    expect(events).toEqual(['password changed', 'refresh']);
  });

  test('refresh a 401 inside the lock and retry, without waiting on themselves', async () => {
    setSession(OLD);
    const locks = stubWebLocks();
    const refresh = refreshEndpoint();
    const seen: (string | null)[] = [];
    server.use(
      http.patch('/api/me/password', ({ request }) => {
        const auth = request.headers.get('authorization');
        seen.push(auth);
        return auth === `Bearer ${NEW.accessToken}`
          ? HttpResponse.json({ ok: true })
          : apiError(401, 'UNAUTHORIZED', 'Token expired');
      }),
    );

    expect(await api.patch('/me/password', {}, { holdsRefreshLock: true })).toEqual({ ok: true });

    expect(refresh.count).toBe(1);
    expect(seen).toEqual(['Bearer old-token', 'Bearer new-token']);
    expect(locks).toHaveBeenCalledTimes(1);
  });

  test('read the token once they hold the lock', async () => {
    setSession(OLD);
    stubWebLocks();
    refreshEndpoint();
    const seen = protectedEndpoint();

    const refreshed = refreshSession();
    const request = api.get('/thing', { holdsRefreshLock: true });

    expect(await request).toEqual({ ok: true });
    await refreshed;
    expect(seen).toEqual(['Bearer new-token']);
  });

  test('are the only requests that take the lock', async () => {
    setSession(NEW);
    const locks = stubWebLocks();
    protectedEndpoint();

    await api.get('/thing');

    expect(locks).not.toHaveBeenCalled();
  });
});
