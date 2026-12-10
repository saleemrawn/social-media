import { MailCheck } from 'lucide-react';
import { useCallback } from 'react';
import { useNavigate } from 'react-router';
import type { CurrentUser } from '@odin/shared';
import { Button, notify, Spinner } from '@/shared/ui';
import { AuthLink } from '../components/AuthLink';
import { FormError } from '../components/FormError';
import { RecoveryHeading } from '../components/RecoveryHeading';
import { ResendVerificationButton } from '../components/ResendVerificationButton';
import { useAuth } from '../useAuth';
import { useLinkToken } from '../useLinkToken';
import { useVerifyEmail } from '../useVerifyEmail';
import type { VerifyOutcome } from '../useVerifyEmail';

function hasSomethingToVerify(user: CurrentUser | null): boolean {
  return user !== null && (!user.emailVerified || user.pendingEmail !== null);
}

function Verifying() {
  return (
    <p className="mt-4 flex items-center gap-2 text-sm text-zinc-600 dark:text-zinc-400">
      <Spinner size={16} label="Verifying your email" />
      <span aria-hidden="true">Verifying your email…</span>
    </p>
  );
}

interface FailureProps {
  outcome: Exclude<VerifyOutcome, { kind: 'verifying' }>;
  onRetry: () => void;
  canResend: boolean;
}

/** Why the link didn't work, with a retry for a passing failure and a new link if possible. */
function Failure({ outcome, onRetry, canResend }: FailureProps) {
  const isRetryable = outcome.kind === 'failed';
  return (
    <div className="mt-4 flex flex-col gap-4">
      <FormError message={isRetryable ? "We couldn't verify your email." : outcome.message} />
      {(isRetryable || canResend) && (
        <div className="flex flex-wrap gap-2">
          {isRetryable && (
            <Button variant="secondary" onClick={onRetry}>
              Try again
            </Button>
          )}
          {canResend && <ResendVerificationButton variant="secondary" size="md" />}
        </div>
      )}
    </div>
  );
}

/**
 * Opens an emailed verification link (spec 5.10), signed in or out. Once the session has
 * settled it spends the token, then sends a signed-in user home with a refetched user, and
 * anyone else to log in.
 */
export function VerifyEmailPage() {
  const token = useLinkToken();
  const { status, user, refreshCurrentUser } = useAuth();
  const navigate = useNavigate();
  const isSignedIn = status === 'authenticated';

  const onVerified = useCallback(async () => {
    notify.success('Email verified');
    if (!isSignedIn) {
      await navigate('/login', { replace: true });
      return;
    }
    await refreshCurrentUser().catch(notify.fromApiError);
    await navigate('/', { replace: true });
  }, [isSignedIn, navigate, refreshCurrentUser]);

  const { outcome, retry } = useVerifyEmail(token, status !== 'loading', onVerified);

  return (
    <section aria-labelledby="verify-email-heading">
      <RecoveryHeading id="verify-email-heading" icon={MailCheck}>
        Verify your email
      </RecoveryHeading>
      {outcome.kind === 'verifying' ? (
        <Verifying />
      ) : (
        <Failure
          outcome={outcome}
          onRetry={retry}
          canResend={isSignedIn && hasSomethingToVerify(user)}
        />
      )}
      <p className="mt-6 text-sm text-zinc-600 dark:text-zinc-400">
        {isSignedIn ? (
          <AuthLink to="/">Back to home</AuthLink>
        ) : (
          <AuthLink to="/login">Back to login</AuthLink>
        )}
      </p>
    </section>
  );
}
