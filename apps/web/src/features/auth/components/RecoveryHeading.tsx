import { KeyRound } from 'lucide-react';
import type { ReactNode } from 'react';
import { Icon } from '@/shared/ui';

/** The page heading for forgot and reset password, with its `KeyRound` icon (spec section 11). */
export function RecoveryHeading({ id, children }: { id: string; children: ReactNode }) {
  return (
    <h1 id={id} className="mb-2 flex items-center gap-2 text-2xl font-bold">
      <Icon icon={KeyRound} size={24} />
      {children}
    </h1>
  );
}
