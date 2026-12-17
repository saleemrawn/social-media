import { useRef } from 'react';
import { Composer, PostCard } from '@/features/posts';
import { usePaginatedList } from '@/shared/hooks/usePaginatedList';
import { EmptyState, PAGE_TITLE, PagedList } from '@/shared/ui';
import { classNames } from '@/shared/utils/classNames';
import type { PagedListMessages } from '@/shared/ui';
import { fetchFeed } from '../api';
import { NewPostsBanner } from '../components/NewPostsBanner';
import { useNewPosts } from '../hooks/useNewPosts';

const FEED_MESSAGES: PagedListMessages = {
  loading: 'Loading feed',
  loadingMore: 'Loading more posts',
  error: "Couldn't load your feed.",
  loadMoreError: "Couldn't load more posts.",
};

/**
 * The home feed with the composer on top (spec 5.3, section 11): the viewer's own and their
 * followees' top-level posts, newest first. View more loads the next page, and a post the
 * viewer publishes appears at the top straight away. Posts that followees publish meanwhile are
 * counted in a banner, which loads the feed again from the top.
 */
export function HomePage() {
  const feed = usePaginatedList(fetchFeed);
  const newPosts = useNewPosts(feed.items);
  const headingRef = useRef<HTMLHeadingElement>(null);

  function showNewPosts(): void {
    newPosts.clear();
    feed.reload();
    // The banner's button goes away, so focus the top of the page, which also scrolls there.
    headingRef.current?.focus();
  }

  return (
    <>
      <h1
        ref={headingRef}
        tabIndex={-1}
        className={classNames('scroll-mt-12 px-2 py-3 outline-none md:scroll-mt-0', PAGE_TITLE)}
      >
        Home
      </h1>
      <Composer onPosted={feed.prepend} />
      <NewPostsBanner count={newPosts.count} onShow={showNewPosts} />
      <PagedList
        list={feed}
        label="Feed"
        renderItem={(post) => <PostCard post={post} onDeleted={({ id }) => feed.remove(id)} />}
        empty={
          <EmptyState title="Your feed is empty">Follow a few people to fill your feed.</EmptyState>
        }
        messages={FEED_MESSAGES}
      />
    </>
  );
}
