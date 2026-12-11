import { useRef, useState } from 'react';
import { isApiStatus } from '@/shared/api';
import { notify } from '@/shared/ui';
import { acceptFollowRequest, rejectFollowRequest } from '../api';

/** Where one request stands: still pending, or how it ended. */
export type FollowRequestOutcome = 'pending' | 'accepted' | 'rejected' | 'withdrawn';

/**
 * Accept or reject one follow request, waiting for the server (spec 5.4). `onSettled` runs
 * once the request is gone. A `404` on accept means the requester cancelled (or left)
 * meanwhile, so the row says it is no longer pending; any other failure shows a toast and
 * leaves the request pending. Clicks while a call is in flight are ignored.
 */
export function useFollowRequest(userId: string, onSettled?: () => void) {
  const [outcome, setOutcome] = useState<FollowRequestOutcome>('pending');
  const [isPending, setIsPending] = useState(false);
  const isPendingRef = useRef(false);

  async function run(
    request: (userId: string) => Promise<void>,
    success: FollowRequestOutcome,
  ): Promise<void> {
    if (isPendingRef.current) return;
    isPendingRef.current = true;
    setIsPending(true);
    try {
      await request(userId);
      setOutcome(success);
      onSettled?.();
    } catch (error) {
      if (isApiStatus(error, 404)) setOutcome('withdrawn');
      else notify.fromApiError(error);
    } finally {
      isPendingRef.current = false;
      setIsPending(false);
    }
  }

  return {
    outcome,
    isPending,
    accept: () => run(acceptFollowRequest, 'accepted'),
    reject: () => run(rejectFollowRequest, 'rejected'),
  };
}
