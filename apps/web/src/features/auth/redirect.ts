/** Router state that carries where to go after signing in. */
export interface FromState {
  from: string;
}

/** The in-app path a signed-out user asked for, read defensively from untyped router state. */
export function redirectTarget(state: unknown): string {
  if (typeof state !== 'object' || state === null || !('from' in state)) return '/';
  const { from } = state;
  // Only same-app paths: never a protocol-relative or absolute URL.
  return typeof from === 'string' && from.startsWith('/') && !from.startsWith('//') ? from : '/';
}

/** Router state for /reactivate: where the user was headed, and the email they logged in with. */
export interface ReactivateState extends Partial<FromState> {
  email?: string;
}

/**
 * The email to prefill on /reactivate (spec 5.8), read defensively from untyped router state.
 * Only the email travels in state: history state persists, so the password never does.
 */
export function prefilledEmail(state: unknown): string {
  if (typeof state !== 'object' || state === null || !('email' in state)) return '';
  const { email } = state;
  return typeof email === 'string' ? email : '';
}

/** The `from` part of router state, to pass along between the auth pages. */
export function fromState(state: unknown): Partial<FromState> {
  if (typeof state !== 'object' || state === null || !('from' in state)) return {};
  const { from } = state;
  return typeof from === 'string' ? { from } : {};
}
