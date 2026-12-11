import { CalendarDays, Lock } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import type { Profile } from '@odin/shared';
import { Avatar, Icon } from '@/shared/ui';
import { classNames } from '@/shared/utils/classNames';
import { formatJoinDate } from '@/shared/utils/formatPostTime';

const MUTED = 'text-zinc-600 dark:text-zinc-400';
const SMALL_ICON_SIZE = 16;

export interface ProfileHeaderProps {
  profile: Profile;
  /** The live count: following or unfollowing changes it before the profile is fetched again. */
  followerCount: number;
  /** Whether the follow lists are open to the viewer; otherwise the counts aren't links. */
  canViewLists: boolean;
  /** Edit profile on your own profile; Unblock for a user you block; else Follow and Block. */
  action: ReactNode;
}

interface CountProps {
  count: number;
  label: string;
  to: string;
  isLink: boolean;
}

function Count({ count, label, to, isLink }: CountProps) {
  const content = (
    <>
      <span className="font-semibold text-zinc-900 dark:text-zinc-100">{count}</span> {label}
    </>
  );
  if (!isLink) return <span className={MUTED}>{content}</span>;
  return (
    <Link
      to={to}
      className={classNames(
        'rounded-sm hover:underline',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600',
        MUTED,
      )}
    >
      {content}
    </Link>
  );
}

/**
 * A profile's header (spec 5.1): shown to anyone who can find the account, private or not.
 * The avatar, name, username, bio, join date and follow counts, with the viewer's action.
 */
export function ProfileHeader({
  profile,
  followerCount,
  canViewLists,
  action,
}: ProfileHeaderProps) {
  const { username, displayName, relationship } = profile;

  return (
    <section
      aria-label="Profile"
      className="border-b border-zinc-200 px-4 py-4 dark:border-zinc-800"
    >
      <div className="flex items-start justify-between gap-4">
        <Avatar src={profile.avatarUrl} name={displayName} size="lg" />
        {action}
      </div>

      <p className="mt-3 flex items-center gap-1 text-xl font-bold">
        <span className="truncate">{displayName}</span>
        {profile.isPrivate && <Icon icon={Lock} label="Private account" className="shrink-0" />}
      </p>
      <p className={classNames('flex flex-wrap items-center gap-2', MUTED)}>
        <span>@{username}</span>
        {relationship.followedBy && (
          <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-xs font-medium dark:bg-zinc-800">
            Follows you
          </span>
        )}
      </p>

      {profile.bio !== '' && <p className="mt-3 break-words whitespace-pre-wrap">{profile.bio}</p>}

      <p className={classNames('mt-3 flex items-center gap-1 text-sm', MUTED)}>
        <Icon icon={CalendarDays} size={SMALL_ICON_SIZE} />
        {formatJoinDate(profile.createdAt)}
      </p>

      <p className="mt-3 flex gap-4 text-sm">
        <Count
          count={profile.followingCount}
          label="Following"
          to={`/${username}/following`}
          isLink={canViewLists}
        />
        <Count
          count={followerCount}
          label={followerCount === 1 ? 'Follower' : 'Followers'}
          to={`/${username}/followers`}
          isLink={canViewLists}
        />
      </p>
    </section>
  );
}
