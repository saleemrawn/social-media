import { useCallback } from 'react';
import { NavLink, useParams } from 'react-router';
import type { UserSummary } from '@odin/shared';
import { isApiStatus } from '@/shared/api';
import { usePaginatedList } from '@/shared/hooks/usePaginatedList';
import { EmptyState, InfiniteList, PageHeader, UserListItem } from '@/shared/ui';
import { classNames } from '@/shared/utils/classNames';
import { fetchFollowList } from '../api';
import type { FollowListKind } from '../api';

const COPY: Readonly<Record<FollowListKind, { title: string; empty: string; emptyHint: string }>> =
  {
    followers: {
      title: 'Followers',
      empty: 'No followers yet',
      emptyHint: 'People who follow this account show up here.',
    },
    following: {
      title: 'Following',
      empty: 'Not following anyone yet',
      emptyHint: 'Accounts this user follows show up here.',
    },
  };

const KINDS: readonly FollowListKind[] = Object.freeze(['followers', 'following']);

function ListNav({ username }: { username: string }) {
  return (
    <nav aria-label="Follow lists" className="flex border-b border-zinc-200 dark:border-zinc-800">
      {KINDS.map((kind) => (
        <NavLink
          key={kind}
          to={`/${username}/${kind}`}
          className={({ isActive }) =>
            classNames(
              'flex-1 border-b-2 px-4 py-3 text-center text-sm font-semibold transition-colors',
              'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-sky-600',
              isActive
                ? 'border-sky-600 text-zinc-900 dark:border-sky-400 dark:text-zinc-100'
                : 'border-transparent text-zinc-500 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-900',
            )
          }
        >
          {COPY[kind].title}
        </NavLink>
      ))}
    </nav>
  );
}

interface FollowListProps {
  username: string;
  kind: FollowListKind;
}

function FollowList({ username, kind }: FollowListProps) {
  const list = usePaginatedList(
    useCallback(
      (cursor: string | null, signal: AbortSignal) =>
        fetchFollowList(username, kind, cursor, signal),
      [username, kind],
    ),
  );
  const copy = COPY[kind];

  // A private account's lists answer 403, and an unavailable account 404 (spec 5.1, 5.5).
  if (list.status === 'error' && isApiStatus(list.error, 403)) {
    return (
      <EmptyState title="These lists are protected">
        Only approved followers can see who @{username} follows and who follows them.
      </EmptyState>
    );
  }
  if (list.status === 'error' && isApiStatus(list.error, 404, 400)) {
    return (
      <EmptyState title="This account is unavailable">
        It may not exist, or you may not have access to it.
      </EmptyState>
    );
  }
  return (
    <InfiniteList<UserSummary>
      list={list}
      label={copy.title}
      renderItem={(user) => <UserListItem user={user} />}
      empty={<EmptyState title={copy.empty}>{copy.emptyHint}</EmptyState>}
      messages={{
        loading: `Loading ${copy.title.toLowerCase()}`,
        loadingMore: 'Loading more accounts',
        error: "Couldn't load this list.",
        loadMoreError: "Couldn't load more accounts.",
      }}
    />
  );
}

export interface FollowListPageProps {
  kind: FollowListKind;
}

/**
 * `/:username/followers` and `/:username/following` (spec section 11): the accounts, newest
 * follow first, with links between the two lists. Keyed by user and list, so each loads afresh.
 */
export function FollowListPage({ kind }: FollowListPageProps) {
  const { username = '' } = useParams();

  return (
    <>
      <PageHeader title={COPY[kind].title} subtitle={`@${username}`} />
      <ListNav username={username} />
      <FollowList key={`${username}/${kind}`} username={username} kind={kind} />
    </>
  );
}
