import { useId } from 'react';
import type { ReactNode } from 'react';
import { classNames } from '@/shared/utils/classNames';

/** What a field's control needs to be labelled and described. */
export interface FieldControlProps {
  id: string;
  'aria-invalid': true | undefined;
  'aria-describedby': string | undefined;
  /** The border colour for the error state; add the control's own classes to it. */
  className: string;
}

export interface FormFieldProps {
  label: string;
  /** Shown under the control and announced with it; replaces the hint while set. */
  error?: string;
  /** Guidance shown under the control while there is no error. */
  hint?: string;
  className?: string;
  /** Renders the control (an input, a textarea) with the props that tie it to the label. */
  children: (control: FieldControlProps) => ReactNode;
}

/** Shared by the controls' classes: the box, its colours and the focus ring. */
export const CONTROL_CLASSES =
  'w-full rounded-lg border bg-white px-3 text-base text-zinc-900 ' +
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 ' +
  'dark:bg-zinc-900 dark:text-zinc-100';

/**
 * A label, a control and its error (or hint), tied together with `htmlFor` and
 * `aria-describedby`. `TextField` and `TextAreaField` render their control inside it.
 */
export function FormField({ label, error, hint, className, children }: FormFieldProps) {
  const id = useId();
  const descriptionId = `${id}-description`;
  const description = error ?? hint;

  return (
    <div className={classNames('flex flex-col gap-1', className)}>
      <label htmlFor={id} className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
        {label}
      </label>
      {children({
        id,
        'aria-invalid': error ? true : undefined,
        'aria-describedby': description ? descriptionId : undefined,
        className: classNames(
          CONTROL_CLASSES,
          error ? 'border-red-600 dark:border-red-500' : 'border-zinc-300 dark:border-zinc-700',
        ),
      })}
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
