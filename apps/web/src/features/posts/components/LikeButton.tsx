import { Heart } from 'lucide-react';
import { FOCUS_RING, Icon } from '@/shared/ui';
import { classNames } from '@/shared/utils/classNames';
import { plural } from '@/shared/utils/plural';
import { useLike } from '../hooks/useLike';
import type { LikeTarget } from '../hooks/useLike';

const ICON_SIZE = 18;

const BASE_CLASSES = classNames(
  'inline-flex items-center gap-1 rounded-sm transition-colors hover:text-accent',
  FOCUS_RING,
);
const LIKED_CLASSES = 'font-semibold text-accent';

/**
 * The like count as a toggle (spec 5.6): pressed when the viewer likes the post. It updates
 * optimistically and stays enabled while unverified (spec 5.10): the API's refusal rolls back.
 * Others' likes move the count live while it is shown.
 */
export function LikeButton({ post }: { post: LikeTarget }) {
  const { likeCount, likedByMe, toggle } = useLike(post);

  return (
    <button
      type="button"
      aria-pressed={likedByMe}
      onClick={() => void toggle()}
      className={classNames(BASE_CLASSES, likedByMe && LIKED_CLASSES)}
    >
      <Icon icon={Heart} size={ICON_SIZE} className={likedByMe ? 'fill-current' : undefined} />
      <span aria-hidden="true">{likeCount}</span>
      <span className="sr-only">Like, {plural(likeCount, 'like')}</span>
    </button>
  );
}
