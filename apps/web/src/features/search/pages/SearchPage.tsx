import type { FormEvent } from 'react';
import { USER_SEARCH_QUERY_MAX_LENGTH } from '@odin/shared';
import { CARD, EmptyState, PAGE_TITLE, TextField } from '@/shared/ui';
import { classNames } from '@/shared/utils/classNames';
import { SearchResults } from '../components/SearchResults';
import { useSearchQuery } from '../hooks/useSearchQuery';

/**
 * `/search` (spec section 11): find accounts by the start of their username or display name.
 * Results follow the typing after a short pause, or at once on Enter.
 */
export function SearchPage() {
  const { query, draft, setDraft, commitNow } = useSearchQuery();

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    commitNow();
  }

  return (
    <>
      <h1 className={classNames('px-2 py-3', PAGE_TITLE)}>Search</h1>
      <form role="search" onSubmit={handleSubmit} className={classNames(CARD, 'p-4')}>
        <TextField
          label="Search people"
          type="search"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          maxLength={USER_SEARCH_QUERY_MAX_LENGTH}
          placeholder="Username or name"
          autoComplete="off"
          spellCheck={false}
          enterKeyHint="search"
        />
      </form>
      {query ? (
        <SearchResults key={query} query={query} />
      ) : (
        <EmptyState title="Find people">Search by username or display name.</EmptyState>
      )}
    </>
  );
}
