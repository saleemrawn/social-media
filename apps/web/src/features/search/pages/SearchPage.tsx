import type { FormEvent } from 'react';
import { USER_SEARCH_QUERY_MAX_LENGTH } from '@odin/shared';
import { EmptyState, TextField } from '@/shared/ui';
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
      <h1 className="border-b border-zinc-200 px-4 py-3 text-xl font-bold dark:border-zinc-800">
        Search
      </h1>
      <form
        role="search"
        onSubmit={handleSubmit}
        className="border-b border-zinc-200 p-4 dark:border-zinc-800"
      >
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
