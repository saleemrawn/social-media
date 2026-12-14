/**
 * A stable ref callback that focuses its element when it mounts, e.g. a status that replaces the
 * button that was clicked, so the focus isn't lost with it.
 */
export function focusOnMount(element: HTMLElement | null): void {
  element?.focus();
}
