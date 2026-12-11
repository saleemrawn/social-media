import { useState } from 'react';
import { Tabs } from '@/shared/ui';
import type { TabItem } from '@/shared/ui';
import { AccountSettings } from '../components/AccountSettings';
import { ProfileSettings } from '../components/ProfileSettings';

/** B15–B16 add Privacy & Safety and Deactivate. */
type SettingsTab = 'profile' | 'account';

const TABS: readonly TabItem<SettingsTab>[] = Object.freeze([
  { value: 'profile', label: 'Profile' },
  { value: 'account', label: 'Account' },
]);

/** `/settings` (spec 5.8, section 11): the account's settings, one tab per area. */
export function SettingsPage() {
  const [tab, setTab] = useState<SettingsTab>('profile');

  return (
    <>
      <h1 className="border-b border-zinc-200 px-4 py-3 text-xl font-bold dark:border-zinc-800">
        Settings
      </h1>
      <Tabs items={TABS} value={tab} onChange={setTab} label="Settings">
        {tab === 'profile' ? <ProfileSettings /> : <AccountSettings />}
      </Tabs>
    </>
  );
}
