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
        'flex flex-wrap items-center gap-x-3 gap-y-2 border-b px-4 py-3 text-sm',
        'border-sky-200 bg-sky-50 text-sky-950',
        'dark:border-sky-900 dark:bg-sky-950 dark:text-sky-100',
      )}
    >
      <Icon icon={MailCheck} className="shrink-0 text-sky-700 dark:text-sky-300" />
      <p className="min-w-0 flex-1 break-words">
        Verify <span className="font-semibold">{email}</span> to post and interact.
      </p>
      <ResendVerificationButton />
    </section>
  );
}
