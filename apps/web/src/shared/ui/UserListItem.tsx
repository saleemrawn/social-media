import { Lock } from 'lucide-react';
import { Link } from 'react-router';
import type { UserSummary } from '@odin/shared';
import { classNames } from '@/shared/utils/classNames';
import { Avatar } from './Avatar';
import { Icon } from './Icon';

const BADGE_ICON_SIZE = 14;

export interface UserListItemProps {
  user: UserSummary;
}

/**
 * One user in a list (follow lists, search, follow requests): the avatar, display name and
 * `@username` as a single link to their profile, with a lock for a private account.
 */
export function UserListItem({ user }: UserListItemProps) {
  return (
    <Link
      to={`/${user.username}`}
      className={classNames(
        'flex items-center gap-3 px-4 py-3 transition-colors hover:bg-zinc-50 dark:hover:bg-zinc-900',
        'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-sky-600',
      )}
    >
      <Avatar src={user.avatarUrl} name={user.displayName} />
      <span className="min-w-0 flex-1 text-sm">
        <span className="flex items-center gap-1">
          <span className="truncate font-semibold">{user.displayName}</span>
          {user.isPrivate && (
            <Icon icon={Lock} size={BADGE_ICON_SIZE} label="Private account" className="shrink-0" />
          )}
        </span>
        <span className="block truncate text-zinc-600 dark:text-zinc-400">@{user.username}</span>
      </span>
    </Link>
  );
}
