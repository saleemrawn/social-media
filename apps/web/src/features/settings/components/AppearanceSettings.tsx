import { useTheme } from '@/shared/theme';
import type { ThemePreference } from '@/shared/theme';
import { RadioGroup } from '@/shared/ui';
import type { RadioOption } from '@/shared/ui';
import { SettingsSection } from './SettingsSection';

const THEME_OPTIONS: readonly RadioOption<ThemePreference>[] = Object.freeze([
  { value: 'system', label: 'System', description: "Match your device's setting" },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
]);

/**
 * The Appearance tab (spec section 11): the theme, kept on this device rather than the
 * account. A choice applies at once, so there is no Save and no toast.
 */
export function AppearanceSettings() {
  const { preference, setPreference } = useTheme();

  return (
    <SettingsSection title="Theme">
      <RadioGroup
        legend="Theme"
        isLegendHidden
        options={THEME_OPTIONS}
        value={preference}
        onChange={setPreference}
      />
    </SettingsSection>
  );
}
