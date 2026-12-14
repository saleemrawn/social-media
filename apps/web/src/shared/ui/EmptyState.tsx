import type { ReactNode } from 'react';
import { SECTION_TITLE } from './styles';

export interface EmptyStateProps {
  title: string;
  /** A sentence on why the list is empty or what to do next. */
  children?: ReactNode;
}

/** What a list shows when it has nothing in it. */
export function EmptyState({ title, children }: EmptyStateProps) {
  return (
    <div className="px-4 py-12 text-center">
      <h2 className={SECTION_TITLE}>{title}</h2>
      {children !== undefined && <p className="mt-1 text-ink-muted">{children}</p>}
    </div>
  );
}
