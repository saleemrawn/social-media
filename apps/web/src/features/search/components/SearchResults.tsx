import { useCallback } from 'react';
import { useResource } from '@/shared/hooks/useResource';
import { Button, CARD, EmptyState, Spinner, UserListItem } from '@/shared/ui';
import { classNames } from '@/shared/utils/classNames';
import { searchUsers } from '../api';

export interface SearchResultsProps {
  query: string;
}

/**
 * The accounts matching `query`, ordered by username (spec section 7). Render it keyed by the
 * query, so each search starts afresh.
 */
export function SearchResults({ query }: SearchResultsProps) {
  const results = useResource(
    useCallback((signal: AbortSignal) => searchUsers(query, signal), [query]),
  );

  if (results.status === 'loading') {
    return (
      <div className="flex justify-center py-8">
        <Spinner label="Searching" />
      </div>
    );
  }
  if (results.status === 'error' || !results.data) {
    return (
      <div className="flex flex-col items-center gap-3 px-4 py-8 text-center">
        <p className="text-ink-muted">Couldn&apos;t search right now.</p>
        <Button variant="secondary" size="sm" onClick={results.retry}>
          Try again
        </Button>
      </div>
    );
  }
  if (results.data.items.length === 0) {
    return (
      <EmptyState title="No accounts found">
        No username or display name starts with “{query}”.
      </EmptyState>
    );
  }
  return (
    <section aria-label="Search results">
      <ul className={classNames(CARD, 'mt-2.5 divide-y divide-line overflow-hidden')}>
        {results.data.items.map((user) => (
          <li key={user.id}>
            <UserListItem user={user} />
          </li>
        ))}
      </ul>
    </section>
  );
}
