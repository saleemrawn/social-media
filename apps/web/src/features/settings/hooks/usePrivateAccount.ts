import { useRef, useState } from 'react';
import { toCurrentUser, useCurrentUser } from '@/features/auth';
import { updateSessionUser } from '@/shared/api';
import { notify } from '@/shared/ui';
import { updatePrivacy } from '../api';

/**
 * The account's privacy (spec 5.4), read from the session's user. `setPrivate` waits for the
 * server, then puts its answer in the session and toasts; a failure toasts and changes nothing.
 * Calls while one is in flight are ignored.
 */
export function usePrivateAccount() {
  const { isPrivate } = useCurrentUser();
  const [isSaving, setIsSaving] = useState(false);
  const isSavingRef = useRef(false);

  async function setPrivate(next: boolean): Promise<void> {
    if (isSavingRef.current) return;
    isSavingRef.current = true;
    setIsSaving(true);
    try {
      const saved = await updatePrivacy(next);
      updateSessionUser(toCurrentUser(saved));
      notify.success(`Your account is now ${saved.isPrivate ? 'private' : 'public'}`);
    } catch (error) {
      notify.fromApiError(error);
    } finally {
      isSavingRef.current = false;
      setIsSaving(false);
    }
  }

  return { isPrivate, isSaving, setPrivate };
}
