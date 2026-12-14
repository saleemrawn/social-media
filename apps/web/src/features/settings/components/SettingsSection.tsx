import { useId } from 'react';
import type { ReactNode } from 'react';
import { CARD, SECTION_TITLE } from '@/shared/ui';
import { classNames } from '@/shared/utils/classNames';

export interface SettingsSectionProps {
  title: string;
  children: ReactNode;
}

/** One area of a settings tab: a card named by its `h2`. */
export function SettingsSection({ title, children }: SettingsSectionProps) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className={classNames(CARD, 'flex flex-col gap-4 p-6')}>
      <h2 id={headingId} className={SECTION_TITLE}>
        {title}
      </h2>
      {children}
    </section>
  );
}
