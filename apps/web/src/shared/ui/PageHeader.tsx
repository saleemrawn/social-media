import { ArrowLeft } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router';
import { Button } from './Button';
import { Icon } from './Icon';

/** The first entry of a history stack has this key, so there is no in-app page to go back to. */
const FIRST_HISTORY_KEY = 'default';

export interface PageHeaderProps {
  /** The page's `h1`. */
  title: string;
  /** A muted line under the title, e.g. whose list this is. */
  subtitle?: string;
}

/**
 * A page's top bar: Back, then the title. Back returns to the previous in-app page, or home
 * when the page was opened directly (a link from elsewhere, a reload).
 */
export function PageHeader({ title, subtitle }: PageHeaderProps) {
  const navigate = useNavigate();
  const { key } = useLocation();

  function goBack(): void {
    if (key === FIRST_HISTORY_KEY) void navigate('/');
    else void navigate(-1);
  }

  return (
    <header className="flex items-center gap-2 border-b border-zinc-200 px-2 py-2 dark:border-zinc-800">
      <Button variant="ghost" size="sm" aria-label="Back" onClick={goBack}>
        <Icon icon={ArrowLeft} />
      </Button>
      <div className="min-w-0">
        <h1 className="truncate text-xl font-bold">{title}</h1>
        {subtitle !== undefined && (
          <p className="truncate text-sm text-zinc-600 dark:text-zinc-400">{subtitle}</p>
        )}
      </div>
    </header>
  );
}
