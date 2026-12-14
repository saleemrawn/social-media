import { useId } from 'react';
import type { ReactNode } from 'react';

export interface SettingsSectionProps {
  title: string;
  children: ReactNode;
}

/** One area of a settings tab: a section named by its `h2`. */
export function SettingsSection({ title, children }: SettingsSectionProps) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-4 px-4 py-6">
      <h2 id={headingId} className="text-lg font-bold">
        {title}
      </h2>
      {children}
    </section>
  );
}
