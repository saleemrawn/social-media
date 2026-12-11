import type { UserSummary } from '@odin/shared';
import { Button, UserListItem } from '@/shared/ui';
import { useFollowRequest } from '../hooks/useFollowRequest';
import type { FollowRequestOutcome } from '../hooks/useFollowRequest';

const OUTCOME_TEXT: Readonly<Record<Exclude<FollowRequestOutcome, 'pending'>, string>> = {
  accepted: 'Accepted',
  rejected: 'Removed',
  withdrawn: 'No longer pending',
};

/** A stable ref callback, so the status takes the focus once, when it appears. */
function focusOnMount(element: HTMLElement | null): void {
  element?.focus();
}

export interface FollowRequestItemProps {
  user: UserSummary;
  /** Runs after an accept or reject went through. */
  onSettled?: () => void;
}

/**
 * One incoming follow request: the requester, then Accept and Reject. Once settled, a status
 * replaces the buttons and takes the focus, so it isn't lost with the button that was clicked.
 */
export function FollowRequestItem({ user, onSettled }: FollowRequestItemProps) {
  const { outcome, isPending, accept, reject } = useFollowRequest(user.id, onSettled);

  return (
    <div className="flex items-center">
      <div className="min-w-0 flex-1">
        <UserListItem user={user} />
      </div>
      <div className="flex shrink-0 gap-2 pr-4">
        {outcome === 'pending' ? (
          <>
            <Button
              size="sm"
              aria-label={`Accept @${user.username}`}
              disabled={isPending}
              onClick={() => void accept()}
            >
              Accept
            </Button>
            <Button
              size="sm"
              variant="secondary"
              aria-label={`Reject @${user.username}`}
              disabled={isPending}
              onClick={() => void reject()}
            >
              Reject
            </Button>
          </>
        ) : (
          <p
            role="status"
            tabIndex={-1}
            ref={focusOnMount}
            className="text-sm text-zinc-600 outline-none dark:text-zinc-400"
          >
            {OUTCOME_TEXT[outcome]}
          </p>
        )}
      </div>
    </div>
  );
}
