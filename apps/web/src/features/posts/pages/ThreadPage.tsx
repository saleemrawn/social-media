import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import { useParams } from 'react-router';
import { REALTIME_EVENTS } from '@odin/shared';
import type { PostDTO, ThreadPost } from '@odin/shared';
import { isApiStatus } from '@/shared/api';
import { useGoBack } from '@/shared/hooks/useGoBack';
import { usePaginatedList } from '@/shared/hooks/usePaginatedList';
import { useResource } from '@/shared/hooks/useResource';
import { useSocketEvent } from '@/shared/realtime';
import { Button, CARD, EmptyState, PagedList, PageHeader, Spinner } from '@/shared/ui';
import { classNames } from '@/shared/utils/classNames';
import type { PagedListMessages } from '@/shared/ui';
import { fetchReplies, fetchThread } from '../api';
import { Composer } from '../components/Composer';
import { PostCard } from '../components/PostCard';
import { ThreadPostCard } from '../components/ThreadPostCard';

const REPLIES_MESSAGES: PagedListMessages = {
  loading: 'Loading replies',
  loadingMore: 'Loading more replies',
  error: "Couldn't load the replies.",
  loadMoreError: "Couldn't load more replies.",
};

/** A missing, hidden or fully deleted post is a 404, and an id that isn't a UUID a 400. */
function isNotFound(error: unknown): boolean {
  return isApiStatus(error, 404, 400);
}

function ThreadError({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="flex flex-col items-center gap-3 px-4 py-8 text-center">
      <p className="text-ink-muted">Couldn&apos;t load this post.</p>
      <Button variant="secondary" size="sm" onClick={onRetry}>
        Try again
      </Button>
    </div>
  );
}

/**
 * One post's thread. Keyed by the post id, so focusing another post starts afresh. The thread
 * and the first page of replies load in parallel. A live focused post gets a reply box, and a
 * published reply goes to the top of the replies.
 *
 * A post the viewer deletes here stays as a tombstone while it has replies, as it does on the
 * server (spec 5.2). Without any, a reply leaves the list, and the focused post its page.
 * One deleted elsewhere becomes a tombstone in place, and the viewer stays on the page.
 */
function Thread({ postId }: { postId: string }) {
  const thread = useResource(
    useCallback((signal: AbortSignal) => fetchThread(postId, signal), [postId]),
  );
  const replies = usePaginatedList(
    useCallback(
      (cursor: string | null, signal: AbortSignal) => fetchReplies(postId, cursor, signal),
      [postId],
    ),
  );
  const focusedRef = useRef<HTMLDivElement>(null);
  const goBack = useGoBack();
  // Replies published less those deleted here, on top of the focused post's count as loaded.
  const [replyCountChange, setReplyCountChange] = useState(0);
  const [isDeleted, setIsDeleted] = useState(false);
  const [isDeletedElsewhere, setIsDeletedElsewhere] = useState(false);
  const replyCount = Math.max(0, (thread.data?.post.replyCount ?? 0) + replyCountChange);
  const hasAncestors = (thread.data?.ancestors.length ?? 0) > 0;

  // Its card shows the tombstone; this takes the reply box away.
  useSocketEvent(REALTIME_EVENTS.POST_DELETED, (event) => {
    if (event.postId === postId) setIsDeletedElsewhere(true);
  });

  // With earlier posts above it, the focused post would start off-screen.
  useEffect(() => {
    if (hasAncestors) focusedRef.current?.scrollIntoView({ block: 'start' });
  }, [hasAncestors]);

  // A listed tombstone isn't counted, but it has a live reply below it, so the post stays too.
  const leaveUnlessReplied = useEffectEvent(() => {
    if (replyCount === 0 && replies.items.length === 0) goBack();
  });
  // In an effect, so it never runs once the viewer has left while the delete was in flight.
  useEffect(() => {
    if (isDeleted) leaveUnlessReplied();
  }, [isDeleted]);

  if (thread.status === 'loading') {
    return (
      <div className="flex justify-center py-6">
        <Spinner label="Loading post" />
      </div>
    );
  }
  if (thread.data === null) {
    return isNotFound(thread.error) ? (
      <EmptyState title="Post not found">
        It may have been deleted, or you may not have access to it.
      </EmptyState>
    ) : (
      <ThreadError onRetry={thread.retry} />
    );
  }

  const { post, ancestors } = thread.data;

  function handleReplied(reply: PostDTO): void {
    replies.prepend(reply);
    setReplyCountChange((change) => change + 1);
  }

  function handleReplyDeleted(reply: PostDTO): void {
    setReplyCountChange((change) => change - 1);
    if (reply.replyCount === 0) replies.remove(reply.id);
  }

  return (
    <>
      {hasAncestors && (
        <ol aria-label="Earlier in this thread" className="mb-2.5 flex flex-col gap-2.5">
          {ancestors.map((ancestor) => (
            <li key={ancestor.id} className={CARD}>
              <ThreadPostCard post={ancestor} />
            </li>
          ))}
        </ol>
      )}
      {/* The mobile top bar is sticky, so leave room for it when scrolling here. */}
      <div
        ref={focusedRef}
        className={classNames(CARD, 'mb-2.5 scroll-mt-14 ring-2 ring-accent/40 md:scroll-mt-2')}
      >
        <PostCard post={{ ...post, replyCount }} isFocused onDeleted={() => setIsDeleted(true)} />
      </div>
      {/* A deleted post takes no replies (spec 5.2). */}
      {!post.deleted && !isDeleted && !isDeletedElsewhere && (
        <>
          <hr className="my-4 border-line" />
          <Composer
            replyTo={{ id: post.id, username: post.author.username }}
            onPosted={handleReplied}
          />
        </>
      )}
      <PagedList<ThreadPost>
        list={replies}
        label="Replies"
        renderItem={(reply) => <ThreadPostCard post={reply} onDeleted={handleReplyDeleted} />}
        empty={<EmptyState title="No replies yet">Replies to this post show up here.</EmptyState>}
        messages={REPLIES_MESSAGES}
      />
    </>
  );
}

/**
 * The thread view at `/post/:id` (spec 5.2): the ancestor chain root first, the focused post,
 * then its direct replies oldest first, paginated. Deleted posts show as tombstones and hidden
 * ones as placeholders. A post's time link focuses it.
 */
export function ThreadPage() {
  const { id = '' } = useParams();

  return (
    <>
      <PageHeader title="Post" />
      <Thread key={id} postId={id} />
    </>
  );
}
