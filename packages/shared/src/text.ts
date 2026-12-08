/** Length in Unicode code points, so an emoji counts as one character (not two UTF-16 units). */
export function codePointLength(value: string): number {
  let count = 0;
  for (const _ of value) count += 1;
  return count;
}
