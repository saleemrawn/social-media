import { useLocation, useNavigate } from 'react-router';

/** The first entry of a history stack has this key, so there is no in-app page to go back to. */
const FIRST_HISTORY_KEY = 'default';

/**
 * Returns to the previous in-app page, or home when the page was opened directly (a link from
 * elsewhere, a reload).
 */
export function useGoBack(): () => void {
  const navigate = useNavigate();
  const { key } = useLocation();

  return () => {
    if (key === FIRST_HISTORY_KEY) void navigate('/');
    else void navigate(-1);
  };
}
