import { Heart, MessageCircle, UserCheck, UserPlus } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useId } from 'react';
import { Link } from 'react-router';
import type { NotificationDTO, NotificationType, PostDTO } from '@odin/shared';
import { PostCard } from '@/features/posts';
import { Avatar, Button, Icon } from '@/shared/ui';
import { classNames } from '@/shared/utils/classNames';
import { formatFullTime, formatPostTime } from '@/shared/utils/formatPostTime';

const FOCUS_RING =
  'rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600';
const MUTED = 'text-zinc-600 dark:text-zinc-400';

interface TypeCopy {
  /** Follows the actor's name: "Carol liked your post". */
  text: string;
  icon: LucideIcon;
  iconClassName: string;
}

const ACCENT_ICON_CLASSES = 'text-sky-600 dark:text-sky-400';

const COPY: Readonly<Record<NotificationType, TypeCopy>> = {
  LIKE: {
    text: 'liked your post',
    icon: Heart,
    iconClassName: 'fill-current text-rose-600 dark:text-rose-400',
  },
  REPLY: { text: 'replied to your post', icon: MessageCircle, iconClassName: ACCENT_ICON_CLASSES },
  FOLLOW: { text: 'followed you', icon: UserPlus, iconClassName: ACCENT_ICON_CLASSES },
  FOLLOW_REQUEST: {
    text: 'requested to follow you',
    icon: UserPlus,
    iconClassName: ACCENT_ICON_CLASSES,
  },
  FOLLOW_ACCEPTED: {
    text: 'accepted your follow request',
    icon: UserCheck,
    iconClassName: ACCENT_ICON_CLASSES,
  },
};

/** The liked post's text, plain (its URLs would be links inside a link), linking to it. */
function PostExcerpt({ post }: { post: PostDTO }) {
  return (
    <Link
      to={`/post/${post.id}`}
      className={classNames('mt-1 line-clamp-2 text-sm break-words hover:underline', MUTED)}
    >
      {post.content}
    </Link>
  );
}

export interface NotificationItemProps {
  notification: NotificationDTO;
  /** Opens the follow requests, from a `FOLLOW_REQUEST`. */
  onReviewRequests: () => void;
}

/**
 * One notification (spec 5.7): the type's icon, the actor linked to their profile, what they
 * did and when. A like shows the liked post's text, a reply the reply itself, and a follow
 * request leads to the requests. One that was unread on arrival is tinted and marked "New".
 */
export function NotificationItem({ notification, onReviewRequests }: NotificationItemProps) {
  const sentenceId = useId();
  const { type, actor, post, read, createdAt } = notification;
  const copy = COPY[type];
  const profilePath = `/${actor.username}`;

  return (
    <article
      aria-labelledby={sentenceId}
      className={classNames('flex gap-3 px-4 py-3', !read && 'bg-sky-50 dark:bg-sky-950/40')}
    >
      <Icon icon={copy.icon} className={classNames('mt-1.5 shrink-0', copy.iconClassName)} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          {/* The name link beside it is the one tab stop for the actor. */}
          <Link to={profilePath} tabIndex={-1} aria-hidden="true" className="shrink-0">
            <Avatar src={actor.avatarUrl} name={actor.displayName} size="sm" />
          </Link>
          <p className="min-w-0 flex-1 text-sm">
            <span id={sentenceId}>
              <Link
                to={profilePath}
                className={classNames('font-semibold hover:underline', FOCUS_RING)}
              >
                {actor.displayName}
              </Link>{' '}
              {copy.text}
            </span>{' '}
            <span aria-hidden="true" className={MUTED}>
              ·
            </span>{' '}
            <time
              dateTime={createdAt}
              title={formatFullTime(createdAt)}
              className={classNames('whitespace-nowrap', MUTED)}
            >
              {formatPostTime(createdAt)}
            </time>
          </p>
          {!read && (
            <>
              <span
                aria-hidden="true"
                className="size-2 shrink-0 rounded-full bg-sky-600 dark:bg-sky-400"
              />
              <span className="sr-only">New</span>
            </>
          )}
        </div>
        {type === 'LIKE' && post && <PostExcerpt post={post} />}
        {type === 'REPLY' && post && (
          <div className="mt-2 overflow-hidden rounded-xl border border-zinc-200 dark:border-zinc-800">
            <PostCard post={post} />
          </div>
        )}
        {type === 'FOLLOW_REQUEST' && (
          <Button variant="secondary" size="sm" className="mt-2" onClick={onReviewRequests}>
            Review requests
          </Button>
        )}
      </div>
    </article>
  );
}
