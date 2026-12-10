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
