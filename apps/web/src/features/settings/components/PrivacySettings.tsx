import { BlockedUserList } from '@/features/blocks';
import { PrivateAccountToggle } from './PrivateAccountToggle';
import { SettingsSection } from './SettingsSection';

/**
 * The Privacy tab (spec 5.8): the private account switch, then the blocked accounts. The list
 * is its own region named "Blocked accounts", so its heading needs no section around it.
 */
export function PrivacySettings() {
  return (
    <div className="divide-y divide-zinc-200 dark:divide-zinc-800">
      <SettingsSection title="Private account">
        <PrivateAccountToggle />
      </SettingsSection>
      <div className="flex flex-col gap-2 pt-6">
        <h2 className="px-4 text-lg font-bold">Blocked accounts</h2>
        <BlockedUserList />
      </div>
    </div>
  );
}
