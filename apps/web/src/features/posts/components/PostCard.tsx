import { Heart, Lock, MessageCircle } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useId } from 'react';
import { Link } from 'react-router';
import type { PostDTO } from '@odin/shared';
import { Avatar, Icon } from '@/shared/ui';
import { classNames } from '@/shared/utils/classNames';
import { formatFullTime, formatPostTime } from '@/shared/utils/formatPostTime';
import { NOTICE_CLASSES } from './noticeClasses';
import { PostContent } from './PostContent';

const FOCUS_RING =
  'rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600';
const MUTED = 'text-zinc-600 dark:text-zinc-400';
const BADGE_ICON_SIZE = 14;
const COUNT_ICON_SIZE = 18;

function Timestamp({ iso }: { iso: string }) {
  return (
    <time dateTime={iso} title={formatFullTime(iso)}>
      {formatPostTime(iso)}
    </time>
  );
}

interface CountProps {
  icon: LucideIcon;
  value: number;
  /** What screen readers hear, e.g. "3 replies". */
  label: string;
  className?: string;
  iconClassName?: string;
}

/** A read-only count; the like count becomes a button in B9. */
function Count({ icon, value, label, className, iconClassName }: CountProps) {
  return (
    <span className={classNames('inline-flex items-center gap-1', className)}>
      <Icon icon={icon} size={COUNT_ICON_SIZE} className={iconClassName} />
      <span aria-hidden="true">{value}</span>
      <span className="sr-only">{label}</span>
    </span>
  );
}

export interface PostCardProps {
  post: PostDTO;
  /** The thread's focused post (spec 5.2): marked as current, with no link to itself. */
  isFocused?: boolean;
}

function plural(count: number, singular: string, pluralForm: string): string {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}

function likeLabel({ likeCount, likedByMe }: PostDTO): string {
  const label = plural(likeCount, 'like', 'likes');
  return likedByMe ? `${label}, including yours` : label;
}

/** A deleted post that still has replies (spec 5.2): no author or content, just a notice. */
function Tombstone({ post, isFocused }: Required<PostCardProps>) {
  return (
    <article
      aria-label="Deleted post"
      aria-current={isFocused ? 'page' : undefined}
      className="px-4 py-3"
    >
      <p className={classNames('flex flex-wrap gap-x-2', NOTICE_CLASSES)}>
        This post was deleted
        {!isFocused && (
          <Link
            to={`/post/${post.id}`}
            className={classNames('text-sky-700 hover:underline dark:text-sky-400', FOCUS_RING)}
          >
            View thread
          </Link>
        )}
      </p>
    </article>
  );
}

/**
 * One post (spec section 11): the author linked to their profile, the time linked to the
 * thread, an "edited" marker, the content and its reply and like counts. A deleted post is a
 * tombstone. The focused post of a thread shows its full time and larger text instead.
 */
export function PostCard({ post, isFocused = false }: PostCardProps) {
  const nameId = useId();
  const { author } = post;
  const profilePath = `/${author.username}`;

  if (post.deleted) return <Tombstone post={post} isFocused={isFocused} />;

  return (
    <article
      aria-labelledby={nameId}
      aria-current={isFocused ? 'page' : undefined}
      className="flex gap-3 px-4 py-3"
    >
      {/* The name link below is the one tab stop for the author. */}
      <Link to={profilePath} tabIndex={-1} aria-hidden="true" className="shrink-0">
        <Avatar src={author.avatarUrl} name={author.displayName} />
      </Link>

      <div className="min-w-0 flex-1">
        <header className="flex flex-wrap items-baseline gap-x-1 text-sm">
          <Link
            to={profilePath}
            className={classNames('flex min-w-0 items-baseline gap-1 hover:underline', FOCUS_RING)}
          >
            <span id={nameId} className="truncate font-semibold">
              {author.displayName}
            </span>
            {author.isPrivate && (
              <Icon
                icon={Lock}
                size={BADGE_ICON_SIZE}
                label="Private account"
                className="shrink-0 self-center"
              />
            )}{' '}
            <span className={classNames('truncate', MUTED)}>@{author.username}</span>
          </Link>
          <span aria-hidden="true" className={MUTED}>
            ·
          </span>
          {isFocused ? (
            <time dateTime={post.createdAt} className={MUTED}>
              {formatFullTime(post.createdAt)}
            </time>
          ) : (
            <Link
              to={`/post/${post.id}`}
              className={classNames('hover:underline', MUTED, FOCUS_RING)}
            >
              <Timestamp iso={post.createdAt} />
            </Link>
          )}
          {post.editedAt !== null && (
            <span className={MUTED}>
              · edited · <Timestamp iso={post.editedAt} />
            </span>
          )}
        </header>

        <div className={classNames('mt-1', isFocused && 'text-lg')}>
          <PostContent content={post.content} />
        </div>

        <footer className={classNames('mt-2 flex gap-8 text-sm', MUTED)}>
          <Count
            icon={MessageCircle}
            value={post.replyCount}
            label={plural(post.replyCount, 'reply', 'replies')}
          />
          <Count
            icon={Heart}
            value={post.likeCount}
            label={likeLabel(post)}
            className={post.likedByMe ? 'text-rose-600 dark:text-rose-400' : undefined}
            iconClassName={post.likedByMe ? 'fill-current' : undefined}
          />
        </footer>
      </div>
    </article>
  );
}
