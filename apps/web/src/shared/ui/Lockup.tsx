import { classNames } from '@/shared/utils/classNames';
import { Mark } from './Mark';

export interface LockupProps {
  /** Size it with a font size (`text-2xl`, …): the mark scales with the wordmark. */
  className?: string;
}

/** The horizontal lockup: the mark (Feather, or Snow on dark), then "odin". Decorative. */
export function Lockup({ className }: LockupProps) {
  return (
    <span
      aria-hidden="true"
      className={classNames('inline-flex items-center gap-[0.22em]', className)}
    >
      <Mark className="size-[0.92em] text-mark" />
      <span className="-mt-[0.12em] leading-none font-extrabold tracking-[-0.055em]">odin</span>
    </span>
  );
}
