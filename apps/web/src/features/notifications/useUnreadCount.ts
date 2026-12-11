import { use } from 'react';
import { UnreadCountContext } from './UnreadCountContext';
import type { UnreadCountContextValue } from './UnreadCountContext';

export function useUnreadCount(): UnreadCountContextValue {
  const value = use(UnreadCountContext);
  if (!value) throw new Error('useUnreadCount must be used inside an UnreadCountProvider');
  return value;
}
