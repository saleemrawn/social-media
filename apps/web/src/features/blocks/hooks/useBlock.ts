import { useRef, useState } from 'react';
import { notify } from '@/shared/ui';
import { blockUser, unblockUser } from '../api';

/**
 * Block and unblock one user, waiting for the server: unblocking reveals content the API
 * refuses until the block is gone. Each action resolves to whether it succeeded; a failure
 * shows a toast. Calls while a request is in flight are ignored and resolve to false.
 */
export function useBlock(username: string) {
  const [isPending, setIsPending] = useState(false);
  const isPendingRef = useRef(false);

  async function run(request: (username: string) => Promise<void>): Promise<boolean> {
    if (isPendingRef.current) return false;
    isPendingRef.current = true;
    setIsPending(true);
    try {
      await request(username);
      return true;
    } catch (error) {
      notify.fromApiError(error);
      return false;
    } finally {
      isPendingRef.current = false;
      setIsPending(false);
    }
  }

  return {
    isPending,
    block: () => run(blockUser),
    unblock: () => run(unblockUser),
  };
}
