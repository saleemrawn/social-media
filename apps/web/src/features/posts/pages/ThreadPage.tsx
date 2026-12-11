import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router';
import type { PostDTO, ThreadPost } from '@odin/shared';
import { isApiStatus } from '@/shared/api';
import { usePaginatedList } from '@/shared/hooks/usePaginatedList';
import { useResource } from '@/shared/hooks/useResource';
import { Button, EmptyState, InfiniteList, PageHeader, Spinner } from '@/shared/ui';
import type { InfiniteListMessages } from '@/shared/ui';
import { fetchReplies, fetchThread } from '../api';
import { Composer } from '../components/Composer';
import { PostCard } from '../components/PostCard';
import { ThreadPostCard } from '../components/ThreadPostCard';

const REPLIES_MESSAGES: InfiniteListMessages = {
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
      <p className="text-zinc-600 dark:text-zinc-400">Couldn&apos;t load this post.</p>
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
  // Replies published here, added to the focused post's count until the thread is reloaded.
  const [addedReplies, setAddedReplies] = useState(0);
  const hasAncestors = (thread.data?.ancestors.length ?? 0) > 0;

  // With earlier posts above it, the focused post would start off-screen.
  useEffect(() => {
    if (hasAncestors) focusedRef.current?.scrollIntoView({ block: 'start' });
  }, [hasAncestors]);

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
    setAddedReplies((count) => count + 1);
  }

  return (
    <>
      {hasAncestors && (
        <ol
          aria-label="Earlier in this thread"
          className="divide-y divide-zinc-200 border-b border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800"
        >
          {ancestors.map((ancestor) => (
            <li key={ancestor.id}>
              <ThreadPostCard post={ancestor} />
            </li>
          ))}
        </ol>
      )}
      {/* The mobile top bar is sticky, so leave room for it when scrolling here. */}
      <div
        ref={focusedRef}
        className="scroll-mt-12 border-b border-zinc-200 bg-sky-50/50 md:scroll-mt-0 dark:border-zinc-800 dark:bg-sky-950/20"
      >
        <PostCard post={{ ...post, replyCount: post.replyCount + addedReplies }} isFocused />
      </div>
      {/* A deleted post takes no replies (spec 5.2). */}
      {!post.deleted && (
        <Composer
          replyTo={{ id: post.id, username: post.author.username }}
          onPosted={handleReplied}
        />
      )}
      <InfiniteList<ThreadPost>
        list={replies}
        label="Replies"
        renderItem={(reply) => <ThreadPostCard post={reply} />}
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
