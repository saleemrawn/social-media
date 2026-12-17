import { useCallback, useState } from 'react';
import type { ComponentType } from 'react';
import type { PostDTO } from '@odin/shared';
import { PostCard, ThreadPostCard } from '@/features/posts';
import { usePaginatedList } from '@/shared/hooks/usePaginatedList';
import { EmptyState, PagedList, Tabs } from '@/shared/ui';
import type { TabItem } from '@/shared/ui';
import { fetchUserLikes, fetchUserPosts, fetchUserReplies } from '../api';
import type { ReplyItem } from '../api';

type ProfileTab = 'posts' | 'replies' | 'likes';

const TABS: readonly TabItem<ProfileTab>[] = Object.freeze([
  { value: 'posts', label: 'Posts' },
  { value: 'replies', label: 'Replies' },
  { value: 'likes', label: 'Likes' },
]);

interface TabProps {
  username: string;
  /** Called once the viewer has deleted a post or reply of theirs shown in a tab. */
  onPostDeleted: (post: PostDTO) => void;
}

function PostsTab({ username, onPostDeleted }: TabProps) {
  const posts = usePaginatedList(
    useCallback(
      (cursor: string | null, signal: AbortSignal) => fetchUserPosts(username, cursor, signal),
      [username],
    ),
  );
  return (
    <PagedList<PostDTO>
      list={posts}
      label="Posts"
      renderItem={(post) => (
        <PostCard
          post={post}
          onDeleted={(deleted) => {
            posts.remove(deleted.id);
            onPostDeleted(deleted);
          }}
        />
      )}
      empty={<EmptyState title="No posts yet">Posts by @{username} show up here.</EmptyState>}
      messages={{
        loading: 'Loading posts',
        loadingMore: 'Loading more posts',
        error: "Couldn't load the posts.",
        loadMoreError: "Couldn't load more posts.",
      }}
    />
  );
}

interface ReplyWithParentProps {
  reply: ReplyItem;
  onParentDeleted: (parent: PostDTO) => void;
  onReplyDeleted: (reply: PostDTO) => void;
}

/**
 * A reply below the post it answers, as a two-post slice of its thread. A deleted parent stays as
 * a tombstone, since it has the reply.
 */
function ReplyWithParent({ reply, onParentDeleted, onReplyDeleted }: ReplyWithParentProps) {
  return (
    <div>
      <div className="relative before:absolute before:top-14 before:bottom-0 before:left-9 before:w-0.5 before:bg-line">
        <ThreadPostCard post={reply.parent} onDeleted={onParentDeleted} />
      </div>
      <PostCard post={reply.post} onDeleted={onReplyDeleted} />
    </div>
  );
}

function RepliesTab({ username, onPostDeleted }: TabProps) {
  const replies = usePaginatedList(
    useCallback(
      (cursor: string | null, signal: AbortSignal) => fetchUserReplies(username, cursor, signal),
      [username],
    ),
  );
  return (
    <PagedList<ReplyItem>
      list={replies}
      label="Replies"
      renderItem={(reply) => (
        <ReplyWithParent
          reply={reply}
          onParentDeleted={onPostDeleted}
          onReplyDeleted={(deleted) => {
            replies.remove(deleted.id);
            onPostDeleted(deleted);
          }}
        />
      )}
      empty={<EmptyState title="No replies yet">Replies by @{username} show up here.</EmptyState>}
      messages={{
        loading: 'Loading replies',
        loadingMore: 'Loading more replies',
        error: "Couldn't load the replies.",
        loadMoreError: "Couldn't load more replies.",
      }}
    />
  );
}

function LikesTab({ username, onPostDeleted }: TabProps) {
  const likes = usePaginatedList(
    useCallback(
      (cursor: string | null, signal: AbortSignal) => fetchUserLikes(username, cursor, signal),
      [username],
    ),
  );
  return (
    <PagedList<PostDTO>
      list={likes}
      label="Likes"
      renderItem={(post) => (
        <PostCard
          post={post}
          onDeleted={(deleted) => {
            likes.remove(deleted.id);
            onPostDeleted(deleted);
          }}
        />
      )}
      empty={<EmptyState title="No likes yet">Posts @{username} likes show up here.</EmptyState>}
      messages={{
        loading: 'Loading likes',
        loadingMore: 'Loading more likes',
        error: "Couldn't load the likes.",
        loadMoreError: "Couldn't load more likes.",
      }}
    />
  );
}

const PANELS: Readonly<Record<ProfileTab, ComponentType<TabProps>>> = {
  posts: PostsTab,
  replies: RepliesTab,
  likes: LikesTab,
};

/**
 * A profile's content (spec section 11): Posts, Replies and Likes. Each tab loads its first
 * page when selected, since switching mounts a fresh list.
 */
export function ProfileTabs({ username, onPostDeleted }: TabProps) {
  const [tab, setTab] = useState<ProfileTab>('posts');
  const Panel = PANELS[tab];

  return (
    <Tabs items={TABS} value={tab} onChange={setTab} label="Profile content">
      <Panel username={username} onPostDeleted={onPostDeleted} />
    </Tabs>
  );
}
