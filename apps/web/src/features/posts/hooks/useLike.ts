import { useRef, useState } from 'react';
import type { PostDTO } from '@odin/shared';
import { notify } from '@/shared/ui';
import { likePost, unlikePost } from '../api';
import { toggledLike } from '../likeState';
import type { LikeSnapshot } from '../likeState';

/** The post the viewer may like, as a PostDTO describes it. */
export type LikeTarget = Pick<PostDTO, 'id' | 'likeCount' | 'likedByMe'>;

/**
 * Like state for one post, updated optimistically (spec section 11): a click likes or unlikes
 * at once, then takes the server's count, which others' likes may have moved. A failure rolls
 * back and shows a toast, e.g. `EMAIL_NOT_VERIFIED` (spec 5.10) or a `404` for a post deleted
 * or hidden meanwhile. Clicks while a request is in flight are ignored.
 */
export function useLike({ id, likeCount, likedByMe }: LikeTarget) {
  const [snapshot, setSnapshot] = useState<LikeSnapshot>(() => ({ likeCount, likedByMe }));
  const isPendingRef = useRef(false);

  async function toggle(): Promise<void> {
    if (isPendingRef.current) return;
    isPendingRef.current = true;
    const before = snapshot;
    const next = toggledLike(before);
    setSnapshot(next);

    try {
      setSnapshot(await (next.likedByMe ? likePost(id) : unlikePost(id)));
    } catch (error) {
      setSnapshot(before);
      notify.fromApiError(error);
    } finally {
      isPendingRef.current = false;
    }
  }

  return { ...snapshot, toggle };
}
