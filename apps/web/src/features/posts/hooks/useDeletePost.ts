import { useRef, useState } from 'react';
import { REALTIME_EVENTS } from '@odin/shared';
import type { PostDTO } from '@odin/shared';
import { isApiStatus } from '@/shared/api';
import { useSocketEvent } from '@/shared/realtime';
import { notify } from '@/shared/ui';
import { deletePost } from '../api';
import { deleteCopy } from '../deleteCopy';

/** Whether the post was deleted while shown, here or elsewhere (by its author in another tab). */
type Deletion = { isDeleted: false } | { isDeleted: true; takesFocus: boolean };

/**
 * Deletes one of the viewer's own posts (spec 5.2), waiting for the server, since a delete can't
 * be undone. Then `isDeleted` is set and `onDeleted` runs, so a list can drop the post. A `404`
 * means it is already gone, which is as good. Any other failure shows a toast and changes
 * nothing. Calls while a request is in flight are ignored.
 *
 * A delete made elsewhere arrives as `post:deleted` (spec section 8; the like button keeps the
 * post subscribed) and only sets `isDeleted`: no toast and no `onDeleted`, so nothing moves in
 * the list. `takesFocus` says whether what replaces the card (`cardRef`) should take the focus:
 * always after a delete here, else only if the focus was in the card.
 */
export function useDeletePost(post: PostDTO, onDeleted?: (post: PostDTO) => void) {
  const [deletion, setDeletion] = useState<Deletion>({ isDeleted: false });
  const [isPending, setIsPending] = useState(false);
  const isPendingRef = useRef(false);
  const wasPushedRef = useRef(false);
  const cardRef = useRef<HTMLElement>(null);

  useSocketEvent(REALTIME_EVENTS.POST_DELETED, ({ postId }) => {
    if (postId !== post.id) return;
    wasPushedRef.current = true;
    // The push about the viewer's own delete comes ahead of its answer: leave it to `remove`.
    if (isPendingRef.current) return;
    const takesFocus = cardRef.current?.contains(document.activeElement) ?? false;
    setDeletion((current) => (current.isDeleted ? current : { isDeleted: true, takesFocus }));
  });

  async function ensureDeleted(): Promise<void> {
    try {
      await deletePost(post.id);
    } catch (error) {
      // Gone all the same: deleted from another tab, or here with the answer lost on the way.
      if (!isApiStatus(error, 404) && !wasPushedRef.current) throw error;
    }
  }

  async function remove(): Promise<void> {
    if (isPendingRef.current) return;
    isPendingRef.current = true;
    setIsPending(true);
    try {
      await ensureDeleted();
      notify.success(deleteCopy(post).deleted);
      setDeletion({ isDeleted: true, takesFocus: true });
      onDeleted?.(post);
    } catch (error) {
      notify.fromApiError(error);
    } finally {
      isPendingRef.current = false;
      setIsPending(false);
    }
  }

  return { deletion, cardRef, isPending, remove };
}
