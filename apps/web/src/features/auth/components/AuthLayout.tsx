import { Outlet } from 'react-router';
import { CARD, Lockup } from '@/shared/ui';
import { classNames } from '@/shared/utils/classNames';

/** The signed-out shell: the lockup above a centered card, with no navigation. */
export function AuthLayout() {
  return (
    <div className="flex min-h-dvh items-start justify-center px-4 py-12 sm:items-center">
      <div className="w-full max-w-sm">
        <p className="mb-6 flex justify-center" aria-hidden="true">
          <Lockup className="text-5xl" />
        </p>
        <main id="main" className={classNames(CARD, 'p-6 sm:p-8')}>
          <Outlet />
        </main>
      </div>
    </div>
  );
}
