/** The account forms only check that the current password is there; the API checks it (spec 5.8). */
export function currentPasswordError(value: string): string | null {
  return value === '' ? 'Current password is required' : null;
}
