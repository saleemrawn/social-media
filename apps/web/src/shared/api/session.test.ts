import { afterEach, describe, expect, test, vi } from 'vitest';
import { aCurrentUser, anAuthResponse } from '@/test/fixtures';
import { getSession, setSession, subscribe, updateSessionUser } from './session';

describe('session store', () => {
  const unsubscribers: (() => void)[] = [];

  afterEach(() => {
    unsubscribers.splice(0).forEach((unsubscribe) => {
      unsubscribe();
    });
  });

  test('starts signed out', () => {
    expect(getSession()).toBeNull();
  });

  test('holds the session it is given and tells subscribers', () => {
    const listener = vi.fn();
    unsubscribers.push(subscribe(listener));
    const session = anAuthResponse();

    setSession(session);

    expect(getSession()).toEqual(session);
    expect(listener).toHaveBeenCalledWith(session);
  });

  test('stops calling a listener once it unsubscribes', () => {
    const listener = vi.fn();
    subscribe(listener)();

    setSession(anAuthResponse());

    expect(listener).not.toHaveBeenCalled();
  });

  test('does not notify when it is cleared while already signed out', () => {
    const listener = vi.fn();
    unsubscribers.push(subscribe(listener));

    setSession(null);

    expect(listener).not.toHaveBeenCalled();
  });

  test('merges changes into the signed-in user, keeping the token, and tells subscribers', () => {
    setSession(anAuthResponse({ accessToken: 'token-1' }));
    const listener = vi.fn();
    unsubscribers.push(subscribe(listener));

    updateSessionUser({ displayName: 'Alice L.', avatarUrl: null });

    const expected = anAuthResponse({
      accessToken: 'token-1',
      user: aCurrentUser({ displayName: 'Alice L.', avatarUrl: null }),
    });
    expect(getSession()).toEqual(expected);
    expect(listener).toHaveBeenCalledWith(expected);
  });

  test('changes nothing while signed out, so a sign-out mid-request wins', () => {
    const listener = vi.fn();
    unsubscribers.push(subscribe(listener));

    updateSessionUser({ displayName: 'Alice L.' });

    expect(getSession()).toBeNull();
    expect(listener).not.toHaveBeenCalled();
  });
});
