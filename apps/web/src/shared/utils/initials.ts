const MAX_INITIALS = 2;

/** Up to two uppercase initials from a display name, counted in code points (emoji-safe). */
export function getInitials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, MAX_INITIALS)
    .map((word) => Array.from(word)[0] ?? '')
    .join('')
    .toUpperCase();
}
