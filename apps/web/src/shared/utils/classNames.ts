/** Joins the truthy class names, so conditional classes read as `isActive && 'font-bold'`. */
export function classNames(...parts: ReadonlyArray<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}
