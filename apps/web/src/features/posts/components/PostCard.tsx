import { Lock, MessageCircle, Pencil } from 'lucide-react';
import { useId } from 'react';
import { Link } from 'react-router';
import type { PostDTO } from '@odin/shared';
import { Avatar, FOCUS_RING, Icon } from '@/shared/ui';
import { classNames } from '@/shared/utils/classNames';
import { focusOnMount } from '@/shared/utils/focusOnMount';
import { formatFullTime, formatPostTime } from '@/shared/utils/formatPostTime';
import { plural } from '@/shared/utils/plural';
import { useDeletePost } from '../hooks/useDeletePost';
import { usePostEdit } from '../hooks/usePostEdit';
import { editCopy } from '../editCopy';
import { ACTION_BUTTON_CLASSES, ACTION_ICON_SIZE } from './actionButton';
import { DeletePostButton } from './DeletePostButton';
import { LikeButton } from './LikeButton';
import { NOTICE_CLASSES } from './noticeClasses';
import { PostContent } from './PostContent';
import { PostEditor } from './PostEditor';
import { PostImages } from './PostImages';

const LINK_FOCUS = classNames('rounded-sm', FOCUS_RING);
const MUTED = 'text-ink-muted';
const BADGE_ICON_SIZE = 14;
const COUNT_ICON_SIZE = 18;

function Timestamp({ iso }: { iso: string }) {
  return (
    <time dateTime={iso} title={formatFullTime(iso)}>
      {formatPostTime(iso)}
    </time>
  );
}

const COUNT_CLASSES = 'inline-flex items-center gap-1';
const COUNT_LINK_CLASSES = classNames(
  COUNT_CLASSES,
  'rounded-sm transition-colors hover:text-accent',
  FOCUS_RING,
);

interface ReplyCountProps {
  postId: string;
  count: number;
  /** The thread's focused post, whose replies are listed right below it: no link to itself. */
  isFocused: boolean;
}

/** The reply count, linked to the thread view, which lists the replies and has the reply box. */
function ReplyCount({ postId, count, isFocused }: ReplyCountProps) {
  const contents = (
    <>
      <Icon icon={MessageCircle} size={COUNT_ICON_SIZE} />
      <span aria-hidden="true">{count}</span>
      <span className="sr-only">{plural(count, 'reply', 'replies')}</span>
    </>
  );

  if (isFocused) return <span className={COUNT_CLASSES}>{contents}</span>;
  return (
    <Link to={`/post/${postId}`} className={COUNT_LINK_CLASSES}>
      {contents}
    </Link>
  );
}

export interface PostCardProps {
  post: PostDTO;
  /** The thread's focused post (spec 5.2): marked as current, with no link to itself. */
  isFocused?: boolean;
  /**
   * Called once the viewer has deleted the post from this card. The card turns into a tombstone by
   * itself, which suits a thread; a list that shows no tombstones drops the post here instead. Not
   * called for a post deleted elsewhere, whose tombstone stays in place until a refetch.
   */
  onDeleted?: (post: PostDTO) => void;
}

interface TombstoneProps {
  postId: string;
  /** Whether there is a thread to link to: the post itself is gone, so only its replies are left. */
  hasThreadLink: boolean;
  isFocused: boolean;
  /** Takes the focus, when it replaces the card that had it. */
  hasFocusOnMount: boolean;
}

/**
 * A deleted post (spec 5.2): no author or content, just a notice. It still has replies, unless it
 * was deleted while on screen.
 */
function Tombstone({ postId, hasThreadLink, isFocused, hasFocusOnMount }: TombstoneProps) {
  return (
    <article
      ref={hasFocusOnMount ? focusOnMount : undefined}
      tabIndex={hasFocusOnMount ? -1 : undefined}
      aria-label="Deleted post"
      aria-current={isFocused ? 'page' : undefined}
      className={classNames('rounded-3xl px-4 py-3', FOCUS_RING)}
    >
      <p className={classNames('flex flex-wrap gap-x-2', NOTICE_CLASSES)}>
        This post was deleted
        {hasThreadLink && (
          <Link
            to={`/post/${postId}`}
            className={classNames('text-accent hover:underline', LINK_FOCUS)}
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
 * thread, an "edited" marker, the content and images, its reply count (also linked to the thread)
 * and the like button. A deleted post is a tombstone. The focused post of a thread shows its full
 * time and larger text instead, and neither its time nor its reply count links to itself.
 *
 * The viewer's own posts and replies can be edited in place (spec 5.2): an editor takes the
 * place of the text and images, and the rest of the card stays. They can also be deleted, after a confirmation.
 * A post deleted elsewhere turns into a tombstone while it is shown.
 */
export function PostCard({ post: initialPost, isFocused = false, onDeleted }: PostCardProps) {
  const nameId = useId();
  const { post, canChange, isEditing, editButtonRef, startEditing, cancelEditing, applyEdit } =
    usePostEdit(initialPost);
  const { deletion, cardRef, isPending: isDeleting, remove } = useDeletePost(post, onDeleted);
  const { author } = post;
  const profilePath = `/${author.username}`;

  if (post.deleted || deletion.isDeleted) {
    return (
      <Tombstone
        postId={post.id}
        hasThreadLink={!isFocused && (post.deleted || post.replyCount > 0)}
        isFocused={isFocused}
        hasFocusOnMount={deletion.isDeleted && deletion.takesFocus}
      />
    );
  }

  return (
    <article
      ref={cardRef}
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
            className={classNames('flex min-w-0 items-baseline gap-1 hover:underline', LINK_FOCUS)}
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
              className={classNames('hover:underline', MUTED, LINK_FOCUS)}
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

        {(isEditing || post.content !== '') && (
          <div className={classNames('mt-1', isFocused && 'text-lg')}>
            {isEditing ? (
              <PostEditor post={post} onSaved={applyEdit} onCancel={cancelEditing} />
            ) : (
              <PostContent content={post.content} />
            )}
          </div>
        )}
        {!isEditing && <PostImages images={post.images} />}

        <footer className={classNames('mt-2 flex gap-8 text-sm', MUTED)}>
          <ReplyCount postId={post.id} count={post.replyCount} isFocused={isFocused} />
          <LikeButton post={post} />
          {canChange && !isEditing && (
            <div className="ml-auto flex gap-4">
              <button
                ref={editButtonRef}
                type="button"
                aria-label={editCopy(post).action}
                title="Edit"
                onClick={startEditing}
                className={ACTION_BUTTON_CLASSES}
              >
                <Icon icon={Pencil} size={ACTION_ICON_SIZE} />
              </button>
              <DeletePostButton post={post} isPending={isDeleting} onDelete={() => void remove()} />
            </div>
          )}
        </footer>
      </div>
    </article>
  );
}
