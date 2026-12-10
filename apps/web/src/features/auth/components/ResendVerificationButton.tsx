import { useState } from 'react';
import { ApiError } from '@/shared/api';
import { Button, notify } from '@/shared/ui';
import type { ButtonProps } from '@/shared/ui';
import { resendVerificationEmail } from '../api';
import { useAuth } from '../useAuth';

type ResendVerificationButtonProps = Pick<ButtonProps, 'variant' | 'size' | 'className'>;

function isNothingToVerify(error: unknown): error is ApiError {
  return error instanceof ApiError && error.code === 'CONFLICT';
}

/**
 * Emails a new verification link (spec 5.10). A `409` means there is nothing left to verify
 * (e.g. the link was opened on another device), so it refetches the user, which hides the
 * banner, instead of reporting an error.
 */
export function ResendVerificationButton({
  variant = 'ghost',
  size = 'sm',
  className,
}: ResendVerificationButtonProps) {
  const { refreshCurrentUser } = useAuth();
  const [isSending, setIsSending] = useState(false);

  async function resend(): Promise<void> {
    setIsSending(true);
    try {
      await resendVerificationEmail();
      notify.success('Verification email sent');
    } catch (error) {
      if (!isNothingToVerify(error)) {
        notify.fromApiError(error);
        return;
      }
      notify.success(error.message);
      await refreshCurrentUser().catch(notify.fromApiError);
    } finally {
      setIsSending(false);
    }
  }

  return (
    <Button
      variant={variant}
      size={size}
      className={className}
      isLoading={isSending}
      onClick={() => void resend()}
    >
      Resend email
    </Button>
  );
}
