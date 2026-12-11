import { BadgeCheck } from 'lucide-react';
import { useState } from 'react';
import { ResendVerificationButton, useCurrentUser } from '@/features/auth';
import { updateSessionUser } from '@/shared/api';
import { Button, Icon, notify } from '@/shared/ui';
import { cancelPendingEmail } from '../api';

/**
 * The address and where it stands (spec 5.10): "Verified", or "Unverified" with a resend. A
 * pending change shows its address with a resend and Cancel, which waits for the server.
 */
export function CurrentEmail() {
  const { email, emailVerified, pendingEmail } = useCurrentUser();
  const [isCancelling, setIsCancelling] = useState(false);

  async function cancel(): Promise<void> {
    setIsCancelling(true);
    try {
      await cancelPendingEmail();
      updateSessionUser({ pendingEmail: null });
      notify.success('Email change cancelled');
    } catch (error) {
      notify.fromApiError(error);
    } finally {
      setIsCancelling(false);
    }
  }

  return (
    <div className="flex flex-col gap-3 text-sm">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="min-w-0 font-semibold break-all">{email}</span>
        {emailVerified ? (
          <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
            <Icon icon={BadgeCheck} size={16} />
            Verified
          </span>
        ) : (
          <>
            <span className="text-amber-700 dark:text-amber-400">Unverified</span>
            <ResendVerificationButton />
          </>
        )}
      </div>
      {pendingEmail !== null && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <p className="min-w-0 text-zinc-600 dark:text-zinc-400">
            Pending: <span className="font-semibold break-all">{pendingEmail}</span>
          </p>
          <ResendVerificationButton />
          <Button variant="ghost" size="sm" isLoading={isCancelling} onClick={() => void cancel()}>
            Cancel
          </Button>
        </div>
      )}
    </div>
  );
}
