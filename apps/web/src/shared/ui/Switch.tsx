import { useId } from 'react';

export interface SwitchProps {
  label: string;
  /** Shown under the label and announced with the switch. */
  description?: string;
  isChecked: boolean;
  /** Asks for the other state; the switch shows `isChecked` until the parent changes it. */
  onChange: (next: boolean) => void;
  disabled?: boolean;
}

const TRACK_CLASSES =
  'relative inline-flex h-6 w-11 shrink-0 rounded-full bg-zinc-300 transition-colors ' +
  'peer-checked:bg-sky-600 peer-disabled:opacity-50 dark:bg-zinc-700 dark:peer-checked:bg-sky-500 ' +
  'peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-sky-600 ' +
  'after:absolute after:top-0.5 after:left-0.5 after:size-5 after:rounded-full after:bg-white ' +
  'after:shadow after:transition-transform peer-checked:after:translate-x-5';

/**
 * An on/off setting: a native checkbox with the switch role (Space toggles it), drawn as a
 * track and thumb. The checkbox is transparent and covers the track, so a click on the track
 * lands on it. Controlled: a click asks `onChange` for the other state.
 */
export function Switch({ label, description, isChecked, onChange, disabled }: SwitchProps) {
  const id = useId();
  const descriptionId = `${id}-description`;

  return (
    <div className="flex items-start justify-between gap-4">
      <div className="flex flex-col gap-1">
        <label htmlFor={id} className="font-medium text-zinc-900 dark:text-zinc-100">
          {label}
        </label>
        {description && (
          <p id={descriptionId} className="text-sm text-zinc-600 dark:text-zinc-400">
            {description}
          </p>
        )}
      </div>
      <span className="relative inline-flex shrink-0">
        <input
          id={id}
          type="checkbox"
          role="switch"
          className="peer absolute inset-0 z-10 cursor-pointer opacity-0 disabled:cursor-not-allowed"
          checked={isChecked}
          disabled={disabled}
          aria-describedby={description ? descriptionId : undefined}
          onChange={(event) => onChange(event.target.checked)}
        />
        <span aria-hidden="true" className={TRACK_CLASSES} />
      </span>
    </div>
  );
}
