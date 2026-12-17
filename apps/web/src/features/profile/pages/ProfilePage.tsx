import { useCallback, useState } from 'react';
import { Link, useParams } from 'react-router';
import type { PostDTO, Profile } from '@odin/shared';
import { useCurrentUser } from '@/features/auth';
import { BlockButton, useBlock } from '@/features/blocks';
import { FollowButton, useFollow } from '@/features/follows';
import { isApiStatus } from '@/shared/api';
import { useResource } from '@/shared/hooks/useResource';
import { Button, EmptyState, FOCUS_RING, PageHeader, Spinner } from '@/shared/ui';
import { classNames } from '@/shared/utils/classNames';
import { fetchProfile } from '../api';
import { blockedProfile, unblockedProfile } from '../blockState';
import { ProfileHeader } from '../components/ProfileHeader';
import { ProfileTabs } from '../components/ProfileTabs';
import { plural } from '@/shared/utils/plural';

/** Styled like a secondary small `Button`. */
const LINK_BUTTON_CLASSES = classNames(
  'inline-flex h-8 items-center rounded-full border px-3 text-sm font-semibold transition-colors',
  'border-line-strong bg-surface text-ink hover:bg-canvas',
  FOCUS_RING,
);

/**
 * Unknown, deactivated and blocking users all answer 404 (spec 5.5), and a malformed
 * username 400; the page must not tell them apart.
 */
function isUnavailable(error: unknown): boolean {
  return isApiStatus(error, 404, 400);
}

/**
 * The header plus whatever the viewer may see below it (spec 5.1, 5.5): the tabs, or a notice
 * for a blocked user or a private account they don't follow. Follow and block state are live,
 * so unfollowing a private account or blocking hides its content at once.
 */
function ProfileView({ profile: fetchedProfile }: { profile: Profile }) {
  const currentUser = useCurrentUser();
  const [profile, setProfile] = useState(fetchedProfile);
  const follow = useFollow(profile);
  const blocker = useBlock(profile.username);
  const isSelf = profile.id === currentUser.id;
  const { blocking } = profile.relationship;
  const canViewContent =
    isSelf || (!blocking && (!profile.isPrivate || follow.status === 'following'));

  // A block removes follows both ways on the server; mirror that once it succeeds.
  async function handleBlock(): Promise<void> {
    if (!(await blocker.block())) return;
    follow.clear();
    setProfile(blockedProfile);
  }

  async function handleUnblock(): Promise<void> {
    if (await blocker.unblock()) setProfile(unblockedProfile);
  }

  // The viewer can also delete a post of theirs from someone else's Replies or Likes tab.
  function handlePostDeleted({ author }: PostDTO): void {
    if (author.id !== profile.id) return;
    setProfile((current) => ({ ...current, postCount: Math.max(0, current.postCount - 1) }));
  }

  const blockButton = (
    <BlockButton
      username={profile.username}
      isBlocking={blocking}
      isPending={blocker.isPending}
      onBlock={() => void handleBlock()}
      onUnblock={() => void handleUnblock()}
    />
  );

  let action;
  if (isSelf) {
    action = (
      <Link to="/settings" className={LINK_BUTTON_CLASSES}>
        Edit profile
      </Link>
    );
  } else if (blocking) {
    action = blockButton;
  } else {
    action = (
      <div className="flex items-center gap-2">
        <FollowButton
          status={follow.status}
          isPrivate={profile.isPrivate}
          onToggle={() => void follow.toggle()}
        />
        {blockButton}
      </div>
    );
  }

  return (
    <>
      <PageHeader title={profile.displayName} subtitle={plural(profile.postCount, 'post')} />
      <ProfileHeader
        profile={profile}
        followerCount={follow.followerCount}
        canViewLists={canViewContent}
        action={action}
      />
      {blocking ? (
        <EmptyState title={`You blocked @${profile.username}`}>
          Their posts are hidden while they&apos;re blocked.
        </EmptyState>
      ) : canViewContent ? (
        <ProfileTabs username={profile.username} onPostDeleted={handlePostDeleted} />
      ) : (
        <EmptyState title="These posts are protected">
          Only approved followers can see @{profile.username}&apos;s posts.
        </EmptyState>
      )}
    </>
  );
}

function ProfileContent({ username }: { username: string }) {
  const profile = useResource(
    useCallback((signal: AbortSignal) => fetchProfile(username, signal), [username]),
  );

  if (profile.status === 'loading') {
    return (
      <>
        <PageHeader title="Profile" />
        <div className="flex justify-center py-6">
          <Spinner label="Loading profile" />
        </div>
      </>
    );
  }
  if (profile.data === null) {
    return (
      <>
        <PageHeader title="Profile" />
        {isUnavailable(profile.error) ? (
          <EmptyState title="This account is unavailable">
            It may not exist, or you may not have access to it.
          </EmptyState>
        ) : (
          <div className="flex flex-col items-center gap-3 px-4 py-8 text-center">
            <p className="text-ink-muted">Couldn&apos;t load this profile.</p>
            <Button variant="secondary" size="sm" onClick={profile.retry}>
              Try again
            </Button>
          </div>
        )}
      </>
    );
  }
  return <ProfileView profile={profile.data} />;
}

/**
 * A user's profile at `/:username` (spec section 11). Keyed by the username, so moving to
 * another profile loads it afresh.
 */
export function ProfilePage() {
  const { username = '' } = useParams();
  return <ProfileContent key={username} username={username} />;
}
