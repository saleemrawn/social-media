import { MailCheck } from 'lucide-react';
import { Icon } from '@/shared/ui';
import { classNames } from '@/shared/utils/classNames';
import { useCurrentUser } from '../useAuth';
import { ResendVerificationButton } from './ResendVerificationButton';

/** Shown at the top of the app while the user's email is unverified (spec section 11, 5.10). */
export function VerifyEmailBanner() {
  const { email, emailVerified } = useCurrentUser();
  if (emailVerified) return null;

  return (
    <section
      aria-label="Email verification"
      className={classNames(
        'mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-3xl px-4 py-3 text-sm',
        'border border-accent/30 bg-accent/10 text-ink',
      )}
    >
      <Icon icon={MailCheck} className="shrink-0 text-accent" />
      <p className="min-w-0 flex-1 break-words">
        Verify <span className="font-semibold">{email}</span> to post and interact.
      </p>
      <ResendVerificationButton />
    </section>
  );
}
