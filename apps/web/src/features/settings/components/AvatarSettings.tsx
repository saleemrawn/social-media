import { Camera } from 'lucide-react';
import { useId, useRef } from 'react';
import type { ChangeEvent } from 'react';
import { AVATAR_MIME_TYPES } from '@odin/shared';
import { useCurrentUser } from '@/features/auth';
import { Avatar, Button, Icon } from '@/shared/ui';
import { useAvatar } from '../hooks/useAvatar';

const ACCEPT = AVATAR_MIME_TYPES.join(',');

/**
 * The avatar (spec section 9): a chosen file uploads at once, and Remove (only with an avatar)
 * falls back to initials. Shows the session's user, so it changes with the account block.
 */
export function AvatarSettings() {
  const { avatarUrl, displayName } = useCurrentUser();
  const avatar = useAvatar();
  const inputRef = useRef<HTMLInputElement>(null);
  const errorId = useId();

  function handleChange(event: ChangeEvent<HTMLInputElement>): void {
    const file = event.target.files?.[0];
    // Cleared, so picking the same file again (e.g. after a failure) still fires a change.
    event.target.value = '';
    if (file) void avatar.upload(file);
  }

  return (
    <div className="flex items-center gap-4">
      <Avatar src={avatarUrl} name={displayName} size="lg" />
      <div className="flex min-w-0 flex-col gap-2">
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            size="sm"
            isLoading={avatar.pendingAction === 'upload'}
            disabled={avatar.isPending}
            aria-describedby={avatar.error === null ? undefined : errorId}
            onClick={() => inputRef.current?.click()}
          >
            {avatar.pendingAction !== 'upload' && <Icon icon={Camera} size={16} />}
            Change avatar
          </Button>
          {avatarUrl !== null && (
            <Button
              variant="ghost"
              size="sm"
              isLoading={avatar.pendingAction === 'remove'}
              disabled={avatar.isPending}
              onClick={() => void avatar.remove()}
            >
              Remove avatar
            </Button>
          )}
        </div>
        <input
          ref={inputRef}
          type="file"
          accept={ACCEPT}
          aria-label="Choose avatar image"
          tabIndex={-1}
          className="hidden"
          disabled={avatar.isPending}
          onChange={handleChange}
        />
        {avatar.error === null ? (
          <p className="text-sm text-zinc-600 dark:text-zinc-400">JPEG, PNG or WebP, up to 2 MB.</p>
        ) : (
          <p id={errorId} role="alert" className="text-sm text-red-700 dark:text-red-400">
            {avatar.error}
          </p>
        )}
      </div>
    </div>
  );
}
