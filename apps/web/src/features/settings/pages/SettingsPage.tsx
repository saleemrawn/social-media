import { useState } from 'react';
import type { ComponentType } from 'react';
import { Tabs } from '@/shared/ui';
import type { TabItem } from '@/shared/ui';
import { AccountSettings } from '../components/AccountSettings';
import { PrivacySettings } from '../components/PrivacySettings';
import { ProfileSettings } from '../components/ProfileSettings';

/** B16 adds Deactivate. */
type SettingsTab = 'profile' | 'account' | 'privacy';

const TABS: readonly TabItem<SettingsTab>[] = Object.freeze([
  { value: 'profile', label: 'Profile' },
  { value: 'account', label: 'Account' },
  { value: 'privacy', label: 'Privacy' },
]);

const PANELS: Readonly<Record<SettingsTab, ComponentType>> = {
  profile: ProfileSettings,
  account: AccountSettings,
  privacy: PrivacySettings,
};

/** `/settings` (spec 5.8, section 11): the account's settings, one tab per area. */
export function SettingsPage() {
  const [tab, setTab] = useState<SettingsTab>('profile');
  const Panel = PANELS[tab];

  return (
    <>
      <h1 className="border-b border-zinc-200 px-4 py-3 text-xl font-bold dark:border-zinc-800">
        Settings
      </h1>
      <Tabs items={TABS} value={tab} onChange={setTab} label="Settings">
        <Panel />
      </Tabs>
    </>
  );
}
