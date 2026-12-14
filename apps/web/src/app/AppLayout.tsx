import { NavLink, Outlet } from 'react-router';
import { LogoutButton, useCurrentUser, VerifyEmailBanner } from '@/features/auth';
import { UnreadBadge, UnreadCountProvider, UnreadCountText } from '@/features/notifications';
import { Avatar, FOCUS_RING, Icon, Lockup, Mark } from '@/shared/ui';
import { classNames } from '@/shared/utils/classNames';
import { navItems } from './navItems';

/** The signed-in user and Log out, at the foot of the sidebar (md+). */
function AccountBlock() {
  const user = useCurrentUser();
  return (
    <div className="mt-auto hidden items-center gap-3 p-3 md:flex md:flex-col lg:flex-row">
      <Avatar src={user.avatarUrl} name={user.displayName} size="sm" />
      <p className="hidden min-w-0 flex-1 text-sm lg:block">
        <span className="block truncate font-semibold">{user.displayName}</span>
        <span className="block truncate text-ink-muted">@{user.username}</span>
      </p>
      <LogoutButton />
    </div>
  );
}

/**
 * The signed-in shell, holding the unread notification count for the nav badge. One <nav> is a
 * bottom tab bar on mobile and a left sidebar from `md` (the mark and icons only until `lg`, then
 * the lockup and labels), beside a centered column of cards on the Ash canvas. Mobile gets a top
 * bar with the lockup and Log out; the sidebar has an account block instead.
 */
export function AppLayout() {
  const { username } = useCurrentUser();
  return (
    <UnreadCountProvider>
      <div className="min-h-dvh md:flex md:justify-center">
        <a
          href="#main"
          className={classNames(
            'sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50',
            'focus:rounded-full focus:bg-primary focus:px-4 focus:py-2 focus:text-on-primary',
            FOCUS_RING,
          )}
        >
          Skip to content
        </a>

        <nav
          aria-label="Main"
          className={classNames(
            'fixed inset-x-0 bottom-0 z-10 border-t border-line bg-surface/95 backdrop-blur',
            'pb-[env(safe-area-inset-bottom)]',
            'md:sticky md:top-0 md:flex md:h-dvh md:w-20 md:shrink-0 md:flex-col md:border-t-0',
            'md:bg-transparent md:p-3',
            'md:pb-3 lg:w-64',
          )}
        >
          <p
            className="hidden px-3 py-2 md:flex md:justify-center lg:justify-start"
            aria-hidden="true"
          >
            <Mark className="size-7 text-mark lg:hidden" />
            <Lockup className="hidden text-3xl lg:inline-flex" />
          </p>
          <ul className="flex justify-around md:mt-4 md:flex-col md:gap-1">
            {navItems(username).map(({ to, label, icon, hasUnreadBadge }) => (
              <li key={to}>
                <NavLink
                  to={to}
                  end={to === '/'}
                  className={({ isActive }) =>
                    classNames(
                      'flex items-center gap-4 rounded-full p-3 transition-colors',
                      'hover:bg-ink/5 md:justify-center lg:justify-start',
                      isActive ? 'font-bold text-ink' : 'text-ink-muted',
                      FOCUS_RING,
                    )
                  }
                >
                  <span className="relative flex">
                    <Icon icon={icon} />
                    {hasUnreadBadge && <UnreadBadge className="absolute -top-2 left-3" />}
                  </span>
                  <span className="sr-only lg:not-sr-only">{label}</span>
                  {hasUnreadBadge && <UnreadCountText />}
                </NavLink>
              </li>
            ))}
          </ul>
          <AccountBlock />
        </nav>

        <header
          className={classNames(
            'sticky top-0 z-10 flex h-12 items-center justify-between px-4 md:hidden',
            'bg-canvas/90 backdrop-blur',
          )}
        >
          <p aria-hidden="true">
            <Lockup className="text-2xl" />
          </p>
          <LogoutButton />
        </header>

        <main
          id="main"
          tabIndex={-1}
          className={classNames(
            'min-h-dvh w-full px-2.5 pb-20 outline-none md:max-w-2xl md:px-4 md:pb-6',
          )}
        >
          <VerifyEmailBanner />
          <Outlet />
        </main>
      </div>
    </UnreadCountProvider>
  );
}
