import { useState } from 'react';
import type { UserSummary } from '@odin/shared';
import { Button, UserListItem } from '@/shared/ui';
import { focusOnMount } from '@/shared/utils/focusOnMount';
import { useBlock } from '../hooks/useBlock';

export interface BlockedUserItemProps {
  user: UserSummary;
}

/**
 * One blocked account with Unblock, which waits for the server. Once unblocked, a status
 * replaces the button and takes the focus, so it isn't lost with the button that was clicked.
 */
export function BlockedUserItem({ user }: BlockedUserItemProps) {
  const { isPending, unblock } = useBlock(user.username);
  const [isUnblocked, setIsUnblocked] = useState(false);

  async function handleUnblock(): Promise<void> {
    if (await unblock()) setIsUnblocked(true);
  }

  return (
    <div className="flex items-center">
      <div className="min-w-0 flex-1">
        <UserListItem user={user} />
      </div>
      <div className="shrink-0 pr-4">
        {isUnblocked ? (
          <p
            role="status"
            tabIndex={-1}
            ref={focusOnMount}
            className="text-sm text-zinc-600 outline-none dark:text-zinc-400"
          >
            Unblocked
          </p>
        ) : (
          <Button
            size="sm"
            variant="secondary"
            aria-label={`Unblock @${user.username}`}
            isLoading={isPending}
            onClick={() => void handleUnblock()}
          >
            Unblock
          </Button>
        )}
      </div>
    </div>
  );
}
