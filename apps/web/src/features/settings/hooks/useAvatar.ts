import { useState } from 'react';
import { AVATAR_FIELD, validateAvatarFile } from '@odin/shared';
import { fieldErrors, updateSessionUser } from '@/shared/api';
import { notify } from '@/shared/ui';
import { removeAvatar, uploadAvatar } from '../api';

export type AvatarAction = 'upload' | 'remove';

/**
 * Uploads or removes the avatar (spec section 9), waiting for the server. Success updates the
 * session's user, so every avatar of the signed-in user follows. A file the client or the API
 * rejects gives an inline `error`; any other failure is a toast and changes nothing.
 */
export function useAvatar() {
  const [pendingAction, setPendingAction] = useState<AvatarAction | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run(action: AvatarAction, task: () => Promise<void>): Promise<void> {
    setPendingAction(action);
    try {
      await task();
    } catch (failure) {
      const message = fieldErrors(failure)[AVATAR_FIELD];
      if (message === undefined) notify.fromApiError(failure);
      else setError(message);
    } finally {
      setPendingAction(null);
    }
  }

  async function upload(file: File): Promise<void> {
    const invalid = validateAvatarFile(file);
    setError(invalid);
    if (invalid !== null) return;
    await run('upload', async () => {
      updateSessionUser(await uploadAvatar(file));
      notify.success('Avatar updated');
    });
  }

  async function remove(): Promise<void> {
    setError(null);
    await run('remove', async () => {
      await removeAvatar();
      updateSessionUser({ avatarUrl: null });
      notify.success('Avatar removed');
    });
  }

  return { pendingAction, isPending: pendingAction !== null, error, upload, remove };
}
