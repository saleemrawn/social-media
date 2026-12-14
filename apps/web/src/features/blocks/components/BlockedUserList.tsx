import type { UserSummary } from '@odin/shared';
import { usePaginatedList } from '@/shared/hooks/usePaginatedList';
import { EmptyState, PagedList } from '@/shared/ui';
import type { PagedListMessages } from '@/shared/ui';
import { fetchBlockedUsers } from '../api';
import { BlockedUserItem } from './BlockedUserItem';

const MESSAGES: PagedListMessages = {
  loading: 'Loading blocked accounts',
  loadingMore: 'Loading more blocked accounts',
  error: "Couldn't load your blocked accounts.",
  loadMoreError: "Couldn't load more blocked accounts.",
};

/** The accounts the viewer blocks (spec 5.8), newest block first, each with Unblock. */
export function BlockedUserList() {
  const blocked = usePaginatedList(fetchBlockedUsers);

  return (
    <PagedList<UserSummary>
      layout="grouped"
      list={blocked}
      label="Blocked accounts"
      renderItem={(user) => <BlockedUserItem user={user} />}
      empty={
        <EmptyState title="No blocked accounts">
          When you block someone, they show up here.
        </EmptyState>
      }
      messages={MESSAGES}
    />
  );
}
