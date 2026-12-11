import type { UserSummary } from '@odin/shared';
import { usePaginatedList } from '@/shared/hooks/usePaginatedList';
import { EmptyState, InfiniteList } from '@/shared/ui';
import type { InfiniteListMessages } from '@/shared/ui';
import { fetchFollowRequests } from '../api';
import { FollowRequestItem } from './FollowRequestItem';

const MESSAGES: InfiniteListMessages = {
  loading: 'Loading follow requests',
  loadingMore: 'Loading more requests',
  error: "Couldn't load your follow requests.",
  loadMoreError: "Couldn't load more requests.",
};

export interface FollowRequestListProps {
  /** Runs after a request is accepted or rejected, e.g. to refresh the unread count. */
  onSettled?: () => void;
}

/** The viewer's incoming follow requests, newest first, each with Accept and Reject. */
export function FollowRequestList({ onSettled }: FollowRequestListProps) {
  const requests = usePaginatedList(fetchFollowRequests);

  return (
    <InfiniteList<UserSummary>
      list={requests}
      label="Follow requests"
      renderItem={(user) => <FollowRequestItem user={user} onSettled={onSettled} />}
      empty={
        <EmptyState title="No pending requests">
          When someone asks to follow your private account, they show up here.
        </EmptyState>
      }
      messages={MESSAGES}
    />
  );
}
