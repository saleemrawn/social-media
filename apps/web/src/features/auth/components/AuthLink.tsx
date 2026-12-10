import { Link, useLocation } from 'react-router';
import type { ReactNode } from 'react';

/** A link between the auth pages that keeps where the user was headed. */
export function AuthLink({ to, children }: { to: string; children: ReactNode }) {
  const state: unknown = useLocation().state;
  return (
    <Link
      to={to}
      state={state}
      className="font-semibold text-sky-700 underline hover:no-underline dark:text-sky-400"
    >
      {children}
    </Link>
  );
}
