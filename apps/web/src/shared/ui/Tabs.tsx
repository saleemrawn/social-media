import { useId } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import { classNames } from '@/shared/utils/classNames';

export interface TabItem<T extends string> {
  value: T;
  label: string;
}

export interface TabsProps<T extends string> {
  items: readonly TabItem<T>[];
  value: T;
  onChange: (value: T) => void;
  /** Accessible name of the tab list. */
  label: string;
  /** The selected tab's panel. */
  children: ReactNode;
}

/** How each key moves the selection: by an offset, or to the first / last tab. */
const KEY_MOVES: Readonly<Record<string, (index: number, count: number) => number>> = {
  ArrowRight: (index, count) => (index + 1) % count,
  ArrowLeft: (index, count) => (index - 1 + count) % count,
  Home: () => 0,
  End: (_index, count) => count - 1,
};

/**
 * Controlled tabs following the WAI-ARIA tabs pattern: arrow keys, Home and End move and
 * select; only the selected tab is in the tab order. Renders the selected panel's content.
 */
export function Tabs<T extends string>({ items, value, onChange, label, children }: TabsProps<T>) {
  const baseId = useId();
  const tabId = (tabValue: T) => `${baseId}-tab-${tabValue}`;
  const panelId = `${baseId}-panel`;

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const move = KEY_MOVES[event.key];
    if (!move) return;
    event.preventDefault();
    const nextIndex = move(index, items.length);
    const next = items[nextIndex];
    if (!next) return;
    onChange(next.value);
    const tabs = event.currentTarget.parentElement?.querySelectorAll<HTMLElement>('[role="tab"]');
    tabs?.[nextIndex]?.focus();
  };

  return (
    <div>
      <div role="tablist" aria-label={label} className="flex border-b border-line">
        {items.map((item, index) => {
          const isSelected = item.value === value;
          return (
            <button
              key={item.value}
              type="button"
              role="tab"
              id={tabId(item.value)}
              aria-selected={isSelected}
              aria-controls={panelId}
              tabIndex={isSelected ? 0 : -1}
              onClick={() => onChange(item.value)}
              onKeyDown={(event) => handleKeyDown(event, index)}
              className={classNames(
                'flex-1 border-b-2 px-4 py-3 text-sm font-semibold transition-colors',
                'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent',
                isSelected
                  ? 'border-accent text-ink'
                  : 'border-transparent text-ink-muted hover:text-ink',
              )}
            >
              {item.label}
            </button>
          );
        })}
      </div>
      <div
        role="tabpanel"
        id={panelId}
        aria-labelledby={tabId(value)}
        tabIndex={0}
        className="pt-2.5"
      >
        {children}
      </div>
    </div>
  );
}
