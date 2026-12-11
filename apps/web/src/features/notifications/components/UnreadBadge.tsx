import { classNames } from '@/shared/utils/classNames';
import { useUnreadCount } from '../useUnreadCount';

/** Counts above this show as "99+". */
export const UNREAD_BADGE_MAX = 99;

/**
 * The unread count as a pill over the Notifications nav icon; nothing when all is read. It is
 * hidden from screen readers: `UnreadCountText`, after the link's label, says it for them.
 */
export function UnreadBadge({ className }: { className?: string }) {
  const { count } = useUnreadCount();
  if (count === 0) return null;

  return (
    <span
      aria-hidden="true"
      className={classNames(
        'min-w-4.5 rounded-full bg-sky-600 px-1 text-center text-[11px] leading-4.5 font-bold',
        'text-white ring-2 ring-white dark:bg-sky-500 dark:text-zinc-950 dark:ring-zinc-950',
        className,
      )}
    >
      {count > UNREAD_BADGE_MAX ? `${UNREAD_BADGE_MAX}+` : count}
    </span>
  );
}

/** ", N unread" for screen readers, so the link reads "Notifications, 3 unread". */
export function UnreadCountText() {
  const { count } = useUnreadCount();
  return count === 0 ? null : <span className="sr-only">, {count} unread</span>;
}
