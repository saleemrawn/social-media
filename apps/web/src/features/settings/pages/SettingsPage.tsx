import { useState } from 'react';
import type { ComponentType } from 'react';
import { PAGE_TITLE, Tabs } from '@/shared/ui';
import { classNames } from '@/shared/utils/classNames';
import type { TabItem } from '@/shared/ui';
import { AccountSettings } from '../components/AccountSettings';
import { AppearanceSettings } from '../components/AppearanceSettings';
import { PrivacySettings } from '../components/PrivacySettings';
import { ProfileSettings } from '../components/ProfileSettings';

type SettingsTab = 'profile' | 'account' | 'privacy' | 'appearance';

const TABS: readonly TabItem<SettingsTab>[] = Object.freeze([
  { value: 'profile', label: 'Profile' },
  { value: 'account', label: 'Account' },
  { value: 'privacy', label: 'Privacy' },
  { value: 'appearance', label: 'Appearance' },
]);

const PANELS: Readonly<Record<SettingsTab, ComponentType>> = {
  profile: ProfileSettings,
  account: AccountSettings,
  privacy: PrivacySettings,
  appearance: AppearanceSettings,
};

/** `/settings` (spec 5.8, section 11): the account's settings, one tab per area. */
export function SettingsPage() {
  const [tab, setTab] = useState<SettingsTab>('profile');
  const Panel = PANELS[tab];

  return (
    <>
      <h1 className={classNames('px-2 py-3', PAGE_TITLE)}>Settings</h1>
      <Tabs items={TABS} value={tab} onChange={setTab} label="Settings">
        <Panel />
      </Tabs>
    </>
  );
}
