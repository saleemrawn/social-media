import { Mark } from '@/shared/ui';

/**
 * Shown while the boot-time refresh decides whether the user is signed in: the mark plays its
 * intro once (still under reduced motion), and screen readers hear "Loading".
 */
export function FullPageSpinner() {
  return (
    <div role="status" className="flex min-h-dvh items-center justify-center">
      <Mark animate className="size-18 text-mark" />
      <span className="sr-only">Loading</span>
    </div>
  );
}
