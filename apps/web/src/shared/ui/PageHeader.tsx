import { ArrowLeft } from 'lucide-react';
import { useGoBack } from '@/shared/hooks/useGoBack';
import { classNames } from '@/shared/utils/classNames';
import { Button } from './Button';
import { Icon } from './Icon';
import { PAGE_TITLE } from './styles';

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
  const goBack = useGoBack();

  return (
    <header className="flex items-center gap-2 px-2 py-3">
      <Button variant="ghost" size="sm" aria-label="Back" onClick={goBack}>
        <Icon icon={ArrowLeft} />
      </Button>
      <div className="min-w-0">
        <h1 className={classNames('truncate', PAGE_TITLE)}>{title}</h1>
        {subtitle !== undefined && <p className="truncate text-sm text-ink-muted">{subtitle}</p>}
      </div>
    </header>
  );
}
