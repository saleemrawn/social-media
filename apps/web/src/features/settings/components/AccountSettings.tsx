import { EmailForm } from './EmailForm';
import { CurrentEmail } from './CurrentEmail';
import { DeactivateForm } from './DeactivateForm';
import { PasswordForm } from './PasswordForm';
import { SettingsSection } from './SettingsSection';
import { UsernameForm } from './UsernameForm';

/**
 * The Account tab (spec 5.8): username, email and password, then deactivation, each asking for
 * the current password. Everything shown comes from the session's user, which each save updates.
 */
export function AccountSettings() {
  return (
    <div className="divide-y divide-zinc-200 dark:divide-zinc-800">
      <SettingsSection title="Username">
        <UsernameForm />
      </SettingsSection>
      <SettingsSection title="Email">
        <CurrentEmail />
        <EmailForm />
      </SettingsSection>
      <SettingsSection title="Password">
        <PasswordForm />
      </SettingsSection>
      <SettingsSection title="Deactivate">
        <DeactivateForm />
      </SettingsSection>
    </div>
  );
}
