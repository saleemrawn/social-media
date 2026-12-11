import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { USER_SEARCH_QUERY_MAX_LENGTH } from '@odin/shared';

/** How long typing must pause before the search runs. */
export const SEARCH_DEBOUNCE_MS = 300;

const QUERY_PARAM = 'q';

/** What the API would search for: trimmed, and no longer than it accepts. */
function toQuery(text: string): string {
  return text.trim().slice(0, USER_SEARCH_QUERY_MAX_LENGTH);
}

/**
 * The search box and the `?q=` it searches for. The URL holds the query, so going back to the
 * page restores its results. Typing updates `draft` at once and the URL after a pause (a
 * replace, so the history keeps one entry per visit), and `commitNow` skips the wait.
 */
export function useSearchQuery() {
  const [searchParams, setSearchParams] = useSearchParams();
  const query = toQuery(searchParams.get(QUERY_PARAM) ?? '');
  const [draft, setDraft] = useState(query);
  const [shownQuery, setShownQuery] = useState(query);

  // The URL changed from outside (e.g. the Search nav item): the box follows it. Our own
  // commits already match the draft, which keeps any whitespace being typed.
  if (query !== shownQuery) {
    setShownQuery(query);
    if (toQuery(draft) !== query) setDraft(query);
  }

  const commit = useCallback(
    (text: string) => {
      const next = toQuery(text);
      setSearchParams(next ? { [QUERY_PARAM]: next } : {}, { replace: true });
    },
    [setSearchParams],
  );

  // Any keystroke or URL change restarts the wait, and leaving the page cancels it.
  useEffect(() => {
    if (toQuery(draft) === query) return;
    const timer = setTimeout(() => commit(draft), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [draft, query, commit]);

  const commitNow = useCallback(() => commit(draft), [commit, draft]);

  return { query, draft, setDraft, commitNow };
}
