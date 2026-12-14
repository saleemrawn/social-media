import { BlockedUserList } from '@/features/blocks';
import { SECTION_TITLE } from '@/shared/ui';
import { classNames } from '@/shared/utils/classNames';
import { PrivateAccountToggle } from './PrivateAccountToggle';
import { SettingsSection } from './SettingsSection';

/**
 * The Privacy tab (spec 5.8): the private account switch, then the blocked accounts. The list
 * is its own region named "Blocked accounts", so its heading needs no section around it.
 */
export function PrivacySettings() {
  return (
    <div className="flex flex-col gap-2.5">
      <SettingsSection title="Private account">
        <PrivateAccountToggle />
      </SettingsSection>
      <div className="flex flex-col gap-2.5 pt-2">
        <h2 className={classNames('px-2', SECTION_TITLE)}>Blocked accounts</h2>
        <BlockedUserList />
      </div>
    </div>
  );
}
