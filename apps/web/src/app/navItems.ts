import { Bell, House, Search, Settings, User } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Shows the unread notification count on the icon. */
  hasUnreadBadge?: boolean;
}

/** Main navigation (spec section 11) for the signed-in user; Profile is their own page. */
export function navItems(username: string): readonly NavItem[] {
  return Object.freeze([
    { to: '/', label: 'Home', icon: House },
    { to: '/search', label: 'Search', icon: Search },
    { to: '/notifications', label: 'Notifications', icon: Bell, hasUnreadBadge: true },
    { to: `/${username}`, label: 'Profile', icon: User },
    { to: '/settings', label: 'Settings', icon: Settings },
  ]);
}
