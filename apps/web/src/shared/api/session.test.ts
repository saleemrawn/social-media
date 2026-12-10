import { afterEach, describe, expect, test, vi } from 'vitest';
import { anAuthResponse } from '@/test/fixtures';
import { getSession, setSession, subscribe } from './session';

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
});
