/** A list endpoint's path for one page (spec section 7): the first page when `cursor` is null. */
export function withCursor(path: string, cursor: string | null): string {
  return cursor === null ? path : `${path}?${new URLSearchParams({ cursor }).toString()}`;
}
