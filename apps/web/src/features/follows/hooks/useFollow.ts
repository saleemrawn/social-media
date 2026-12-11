import { useRef, useState } from 'react';
import type { Relationship } from '@odin/shared';
import { notify } from '@/shared/ui';
import { followUser, unfollowUser } from '../api';
import { followStatusOf, toggledFollowStatus, withFollowStatus } from '../followState';
import type { FollowSnapshot } from '../followState';

/** The account the viewer may follow, as its profile describes it. */
export interface FollowTarget {
  username: string;
  isPrivate: boolean;
  relationship: Relationship;
  followerCount: number;
}

/**
 * Follow state for one account, updated optimistically (spec section 11): following moves to
 * "following" (or "requested" for a private account) at once, then takes the server's answer;
 * unfollowing or cancelling a request moves to "none". A failure rolls back and shows a toast,
 * e.g. `EMAIL_NOT_VERIFIED` (spec 5.10). Clicks while a request is in flight are ignored.
 */
export function useFollow({ username, isPrivate, relationship, followerCount }: FollowTarget) {
  const [snapshot, setSnapshot] = useState<FollowSnapshot>(() => ({
    status: followStatusOf(relationship),
    followerCount,
  }));
  const isPendingRef = useRef(false);

  async function toggle(): Promise<void> {
    if (isPendingRef.current) return;
    isPendingRef.current = true;
    const before = snapshot;
    const next = toggledFollowStatus(before.status, isPrivate);
    setSnapshot(withFollowStatus(before, next));

    try {
      if (next !== 'none') {
        const { state } = await followUser(username);
        setSnapshot((current) => withFollowStatus(current, state));
      } else {
        await unfollowUser(username);
      }
    } catch (error) {
      setSnapshot(before);
      notify.fromApiError(error);
    } finally {
      isPendingRef.current = false;
    }
  }

  /** Drops a follow or request locally, with no request: a block already removed it. */
  function clear(): void {
    setSnapshot((current) => withFollowStatus(current, 'none'));
  }

  return { ...snapshot, toggle, clear };
}
