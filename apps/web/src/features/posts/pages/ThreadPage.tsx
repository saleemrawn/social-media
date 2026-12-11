import { ArrowLeft } from 'lucide-react';
import { useCallback, useEffect, useRef } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router';
import type { ThreadPost } from '@odin/shared';
import { ApiError } from '@/shared/api';
import { usePaginatedList } from '@/shared/hooks/usePaginatedList';
import { useResource } from '@/shared/hooks/useResource';
import { Button, EmptyState, Icon, InfiniteList, Spinner } from '@/shared/ui';
import type { InfiniteListMessages } from '@/shared/ui';
import { fetchReplies, fetchThread } from '../api';
import { PostCard } from '../components/PostCard';
import { ThreadPostCard } from '../components/ThreadPostCard';

/** The first entry of a history stack has this key, so there is no in-app page to go back to. */
const FIRST_HISTORY_KEY = 'default';

const REPLIES_MESSAGES: InfiniteListMessages = {
  loading: 'Loading replies',
  loadingMore: 'Loading more replies',
  error: "Couldn't load the replies.",
  loadMoreError: "Couldn't load more replies.",
};

/** A missing, hidden or fully deleted post is a 404, and an id that isn't a UUID a 400. */
function isNotFound(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 404 || error.status === 400);
}

function ThreadHeader() {
  const navigate = useNavigate();
  const { key } = useLocation();

  function goBack(): void {
    if (key === FIRST_HISTORY_KEY) void navigate('/');
    else void navigate(-1);
  }

  return (
    <header className="flex items-center gap-2 border-b border-zinc-200 px-2 py-2 dark:border-zinc-800">
      <Button variant="ghost" size="sm" aria-label="Back" onClick={goBack}>
        <Icon icon={ArrowLeft} />
      </Button>
      <h1 className="text-xl font-bold">Post</h1>
    </header>
  );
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
 * and the first page of replies load in parallel.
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
        <PostCard post={post} isFocused />
      </div>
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
      <ThreadHeader />
      <Thread key={id} postId={id} />
    </>
  );
}
