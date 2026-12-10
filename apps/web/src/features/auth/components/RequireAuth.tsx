import { Navigate, Outlet, useLocation } from 'react-router';
import { useAuth } from '../useAuth';
import type { FromState } from '../redirect';
import { FullPageSpinner } from './FullPageSpinner';

/** Guards the signed-in app: anonymous users go to /login, which brings them back afterwards. */
export function RequireAuth() {
  const { status } = useAuth();
  const { pathname, search, hash } = useLocation();

  if (status === 'loading') return <FullPageSpinner />;
  if (status === 'anonymous') {
    const state: FromState = { from: `${pathname}${search}${hash}` };
    return <Navigate to="/login" state={state} replace />;
  }
  return <Outlet />;
}
