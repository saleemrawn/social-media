import { useEffect, useEffectEvent, useState } from 'react';

/** Start loading the next page this far before the end of the list comes into view. */
export const INFINITE_SCROLL_MARGIN = '400px';

export interface UseInfiniteScrollOptions {
  /** Off while a page is loading, after a failed page and once there are no more pages. */
  isEnabled: boolean;
}

/**
 * Calls `onReachEnd` when a sentinel element at the end of a list nears the viewport (spec
 * section 11). Spread the returned ref callback onto the sentinel. Toggling `isEnabled`
 * creates a fresh observer, which reports at once whether the sentinel is in view, so a page
 * too short to push the sentinel away still loads the next one.
 */
export function useInfiniteScroll(
  onReachEnd: () => void,
  { isEnabled }: UseInfiniteScrollOptions,
): (element: Element | null) => void {
  const [sentinel, setSentinel] = useState<Element | null>(null);
  const reachEnd = useEffectEvent(onReachEnd);

  useEffect(() => {
    if (!isEnabled || sentinel === null) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) reachEnd();
      },
      { rootMargin: INFINITE_SCROLL_MARGIN },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [isEnabled, sentinel]);

  return setSentinel;
}
