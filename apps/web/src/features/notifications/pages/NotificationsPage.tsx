import { useState } from 'react';
import { REALTIME_EVENTS } from '@odin/shared';
import type { NotificationDTO } from '@odin/shared';
import { FollowRequestList } from '@/features/follows';
import { usePaginatedList } from '@/shared/hooks/usePaginatedList';
import { useSocketEvent } from '@/shared/realtime';
import { EmptyState, InfiniteList, Tabs } from '@/shared/ui';
import type { InfiniteListMessages, TabItem } from '@/shared/ui';
import { fetchNotifications } from '../api';
import { NotificationItem } from '../components/NotificationItem';
import { useMarkShownRead } from '../hooks/useMarkShownRead';
import { useUnreadCount } from '../useUnreadCount';

type NotificationsTab = 'all' | 'requests';

const TABS: readonly TabItem<NotificationsTab>[] = Object.freeze([
  { value: 'all', label: 'All' },
  { value: 'requests', label: 'Follow requests' },
]);

const MESSAGES: InfiniteListMessages = {
  loading: 'Loading notifications',
  loadingMore: 'Loading more notifications',
  error: "Couldn't load your notifications.",
  loadMoreError: "Couldn't load more notifications.",
};

function AllTab({ onReviewRequests }: { onReviewRequests: () => void }) {
  const notifications = usePaginatedList(fetchNotifications);
  // A pushed notification arrives unread, so it is marked read like the rest.
  useSocketEvent(REALTIME_EVENTS.NOTIFICATION_NEW, ({ notification }) => {
    notifications.prepend(notification);
  });
  useMarkShownRead(notifications.items);

  return (
    <InfiniteList<NotificationDTO>
      list={notifications}
      label="Notifications"
      renderItem={(notification) => (
        <NotificationItem notification={notification} onReviewRequests={onReviewRequests} />
      )}
      empty={
        <EmptyState title="No notifications yet">
          Likes, replies and follows show up here.
        </EmptyState>
      }
      messages={MESSAGES}
    />
  );
}

function RequestsTab() {
  // A rejected request takes its notification with it, which may change the count.
  const { refresh } = useUnreadCount();
  return <FollowRequestList onSettled={refresh} />;
}

/**
 * `/notifications` (spec 5.7, section 11): the notifications, newest first, marked read as
 * they are shown (live ones added at the top), and the incoming follow requests in a second tab. Each tab mounts afresh,
 * so a request settled on one shows up changed on the other.
 */
export function NotificationsPage() {
  const [tab, setTab] = useState<NotificationsTab>('all');

  return (
    <>
      <h1 className="border-b border-zinc-200 px-4 py-3 text-xl font-bold dark:border-zinc-800">
        Notifications
      </h1>
      <Tabs items={TABS} value={tab} onChange={setTab} label="Notifications">
        {tab === 'all' ? <AllTab onReviewRequests={() => setTab('requests')} /> : <RequestsTab />}
      </Tabs>
    </>
  );
}
