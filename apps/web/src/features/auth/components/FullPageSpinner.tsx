import { Spinner } from '@/shared/ui';

const SPINNER_SIZE = 32;

/** Shown while the boot-time refresh decides whether the user is signed in. */
export function FullPageSpinner() {
  return (
    <div className="flex min-h-dvh items-center justify-center text-zinc-500">
      <Spinner size={SPINNER_SIZE} />
    </div>
  );
}
