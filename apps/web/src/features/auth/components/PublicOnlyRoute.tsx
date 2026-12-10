import { Navigate, Outlet, useLocation } from 'react-router';
import { useAuth } from '../useAuth';
import { redirectTarget } from '../redirect';
import { FullPageSpinner } from './FullPageSpinner';

/** Guards the auth pages (spec section 11): a signed-in user goes where they were headed. */
export function PublicOnlyRoute() {
  const { status } = useAuth();
  const state: unknown = useLocation().state;

  if (status === 'loading') return <FullPageSpinner />;
  if (status === 'authenticated') return <Navigate to={redirectTarget(state)} replace />;
  return <Outlet />;
}
