import { useId } from 'react';
import type { ReactNode } from 'react';
import { EmailForm } from './EmailForm';
import { CurrentEmail } from './CurrentEmail';
import { PasswordForm } from './PasswordForm';
import { UsernameForm } from './UsernameForm';

function Section({ title, children }: { title: string; children: ReactNode }) {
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

/**
 * The Account tab (spec 5.8): username, email and password, each asking for the current
 * password. Everything shown comes from the session's user, which each save updates.
 */
export function AccountSettings() {
  return (
    <div className="divide-y divide-zinc-200 dark:divide-zinc-800">
      <Section title="Username">
        <UsernameForm />
      </Section>
      <Section title="Email">
        <CurrentEmail />
        <EmailForm />
      </Section>
      <Section title="Password">
        <PasswordForm />
      </Section>
    </div>
  );
}
