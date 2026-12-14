import { KeyRound } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { Icon } from '@/shared/ui';

interface RecoveryHeadingProps {
  id: string;
  /** `KeyRound` for forgot and reset password, `MailCheck` for verify email (spec section 11). */
  icon?: LucideIcon;
  children: ReactNode;
}

/** The page heading for the emailed-link pages, with its icon. */
export function RecoveryHeading({ id, icon = KeyRound, children }: RecoveryHeadingProps) {
  return (
    <h1 id={id} className="mb-2 flex items-center gap-2 text-2xl font-extrabold tracking-[-0.03em]">
      <Icon icon={icon} size={24} />
      {children}
    </h1>
  );
}
