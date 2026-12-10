import { useId } from 'react';
import type { ComponentPropsWithRef } from 'react';
import { classNames } from '@/shared/utils/classNames';

export interface TextFieldProps extends Omit<ComponentPropsWithRef<'input'>, 'id'> {
  label: string;
  /** Shown under the input and announced with it; replaces the hint while set. */
  error?: string;
  /** Guidance shown under the input while there is no error. */
  hint?: string;
}

const INPUT_CLASSES =
  'h-10 w-full rounded-lg border bg-white px-3 text-base text-zinc-900 ' +
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 ' +
  'dark:bg-zinc-900 dark:text-zinc-100';

/** A labelled text input whose error (or hint) is tied to it with `aria-describedby`. */
export function TextField({ label, error, hint, className, ...inputProps }: TextFieldProps) {
  const id = useId();
  const descriptionId = `${id}-description`;
  const description = error ?? hint;

  return (
    <div className={classNames('flex flex-col gap-1', className)}>
      <label htmlFor={id} className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
        {label}
      </label>
      <input
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={description ? descriptionId : undefined}
        className={classNames(
          INPUT_CLASSES,
          error ? 'border-red-600 dark:border-red-500' : 'border-zinc-300 dark:border-zinc-700',
        )}
        {...inputProps}
      />
      {description && (
        <p
          id={descriptionId}
          className={classNames(
            'text-sm',
            error ? 'text-red-700 dark:text-red-400' : 'text-zinc-600 dark:text-zinc-400',
          )}
        >
          {description}
        </p>
      )}
    </div>
  );
}
