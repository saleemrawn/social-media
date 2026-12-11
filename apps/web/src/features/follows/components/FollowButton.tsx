import { UserCheck, UserPlus } from 'lucide-react';
import { Button, Icon } from '@/shared/ui';
import type { FollowStatus } from '../followState';

export interface FollowButtonProps {
  status: FollowStatus;
  /** A private account gets a request rather than a follow (spec 5.4). */
  isPrivate: boolean;
  onToggle: () => void;
}

const BUTTON_ICON_SIZE = 16;

const ACTIVE_LABELS = {
  following: { label: 'Following', hint: 'Unfollow' },
  requested: { label: 'Requested', hint: 'Cancel request' },
} as const;

/**
 * Follow, or request to follow a private account; once following or requested, the same
 * button undoes it. It stays enabled while unverified (spec 5.10): the API's refusal rolls back.
 */
export function FollowButton({ status, isPrivate, onToggle }: FollowButtonProps) {
  if (status === 'none') {
    return (
      <Button size="sm" onClick={onToggle}>
        <Icon icon={UserPlus} size={BUTTON_ICON_SIZE} />
        {isPrivate ? 'Request to follow' : 'Follow'}
      </Button>
    );
  }

  const { label, hint } = ACTIVE_LABELS[status];
  return (
    <Button variant="secondary" size="sm" title={hint} onClick={onToggle}>
      <Icon icon={UserCheck} size={BUTTON_ICON_SIZE} />
      {label}
    </Button>
  );
}
