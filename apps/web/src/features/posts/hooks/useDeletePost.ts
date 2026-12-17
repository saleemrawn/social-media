import { useRef, useState } from 'react';
import type { PostDTO } from '@odin/shared';
import { isApiStatus } from '@/shared/api';
import { notify } from '@/shared/ui';
import { deletePost } from '../api';
import { deleteCopy } from '../deleteCopy';

/** Deletes the post. A `404` means it is already gone (e.g. from another tab), which is as good. */
async function ensureDeleted(id: string): Promise<void> {
  try {
    await deletePost(id);
  } catch (error) {
    if (!isApiStatus(error, 404)) throw error;
  }
}

/**
 * Deletes one of the viewer's own posts (spec 5.2), waiting for the server, since a delete can't
 * be undone. Then `isDeleted` is set and `onDeleted` runs, so a list can drop the post. A failure
 * shows a toast and changes nothing. Calls while a request is in flight are ignored.
 */
export function useDeletePost(post: PostDTO, onDeleted?: (post: PostDTO) => void) {
  const [isDeleted, setIsDeleted] = useState(false);
  const [isPending, setIsPending] = useState(false);
  const isPendingRef = useRef(false);

  async function remove(): Promise<void> {
    if (isPendingRef.current) return;
    isPendingRef.current = true;
    setIsPending(true);
    try {
      await ensureDeleted(post.id);
      notify.success(deleteCopy(post).deleted);
      setIsDeleted(true);
      onDeleted?.(post);
    } catch (error) {
      notify.fromApiError(error);
    } finally {
      isPendingRef.current = false;
      setIsPending(false);
    }
  }

  return { isDeleted, isPending, remove };
}
