import { Outlet } from 'react-router';

/** The signed-out shell: a centered column with the brand and no navigation. */
export function AuthLayout() {
  return (
    <div className="flex min-h-dvh items-start justify-center px-4 py-12 sm:items-center">
      <main id="main" className="w-full max-w-sm">
        <p className="mb-8 text-3xl font-bold" aria-hidden="true">
          Odin
        </p>
        <Outlet />
      </main>
    </div>
  );
}
