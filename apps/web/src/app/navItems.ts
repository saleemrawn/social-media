import { Bell, House, Search, Settings } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
}

/** Main navigation (spec section 11). B2 adds Profile (`User`) and Log out, which need a user. */
export const NAV_ITEMS: readonly NavItem[] = Object.freeze([
  { to: '/', label: 'Home', icon: House },
  { to: '/search', label: 'Search', icon: Search },
  { to: '/notifications', label: 'Notifications', icon: Bell },
  { to: '/settings', label: 'Settings', icon: Settings },
]);
