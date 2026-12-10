import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';

/**
 * Reads the token from an emailed link (reset or verification) once, then strips it from the
 * address bar with a `replace` navigation (`history.replaceState`), so it stays out of history
 * and later referrers. The route element stays mounted, so the token survives in state.
 */
export function useLinkToken(): string | null {
  const [searchParams] = useSearchParams();
  const [token] = useState(() => searchParams.get('token') || null);
  const navigate = useNavigate();
  const isTokenInUrl = searchParams.has('token');

  useEffect(() => {
    if (isTokenInUrl) void navigate({ search: '' }, { replace: true });
  }, [isTokenInUrl, navigate]);

  return token;
}
