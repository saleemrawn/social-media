import type { PostDTO, ThreadPost, UnavailablePost } from '@odin/shared';
import { NOTICE_CLASSES } from './noticeClasses';
import { PostCard } from './PostCard';

function isUnavailable(post: ThreadPost): post is UnavailablePost {
  return 'unavailable' in post;
}

/** Stands in for a post the viewer can't see (spec 5.1), giving away nothing about it. */
function UnavailablePostCard() {
  return (
    <article aria-label="Unavailable post" className="px-4 py-3">
      <p className={NOTICE_CLASSES}>This post is unavailable</p>
    </article>
  );
}

export interface ThreadPostCardProps {
  post: ThreadPost;
  /** Called once the viewer has deleted the post, which shows as a tombstone from then on. */
  onDeleted?: (post: PostDTO) => void;
}

/**
 * An entry in a thread (spec 5.1, 5.2): a placeholder for a post the viewer can't see,
 * otherwise a `PostCard`, which shows a deleted post as a tombstone.
 */
export function ThreadPostCard({ post, onDeleted }: ThreadPostCardProps) {
  return isUnavailable(post) ? (
    <UnavailablePostCard />
  ) : (
    <PostCard post={post} onDeleted={onDeleted} />
  );
}
