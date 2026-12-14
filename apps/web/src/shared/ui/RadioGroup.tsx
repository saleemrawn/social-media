import { useId } from 'react';

export interface RadioOption<T extends string> {
  value: T;
  label: string;
  /** Shown under the label and announced with the radio. */
  description?: string;
}

export interface RadioGroupProps<T extends string> {
  /** Names the group. */
  legend: string;
  /** Keeps the legend for screen readers only, e.g. when a heading above already shows it. */
  isLegendHidden?: boolean;
  options: readonly RadioOption<T>[];
  value: T;
  /** Asks for an option; the group shows `value` until the parent changes it. */
  onChange: (value: T) => void;
}

/**
 * One choice out of a few: native radios in a fieldset, so arrow keys move the choice and
 * only the checked radio is in the tab order. Controlled, like `Switch`.
 */
export function RadioGroup<T extends string>({
  legend,
  isLegendHidden = false,
  options,
  value,
  onChange,
}: RadioGroupProps<T>) {
  const baseId = useId();

  return (
    <fieldset className="flex flex-col gap-3">
      <legend
        className={isLegendHidden ? 'sr-only' : 'mb-1 font-medium text-zinc-900 dark:text-zinc-100'}
      >
        {legend}
      </legend>
      {options.map((option) => {
        const id = `${baseId}-${option.value}`;
        const descriptionId = `${id}-description`;
        return (
          <div key={option.value} className="flex items-start gap-3">
            <input
              id={id}
              type="radio"
              name={baseId}
              value={option.value}
              checked={option.value === value}
              aria-describedby={option.description ? descriptionId : undefined}
              onChange={() => onChange(option.value)}
              className="mt-1 size-4 shrink-0 cursor-pointer accent-sky-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 dark:accent-sky-500"
            />
            <div className="flex flex-col gap-1">
              <label
                htmlFor={id}
                className="cursor-pointer font-medium text-zinc-900 dark:text-zinc-100"
              >
                {option.label}
              </label>
              {option.description && (
                <p id={descriptionId} className="text-sm text-zinc-600 dark:text-zinc-400">
                  {option.description}
                </p>
              )}
            </div>
          </div>
        );
      })}
    </fieldset>
  );
}
