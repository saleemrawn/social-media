import type { ComponentPropsWithRef } from 'react';
import { classNames } from '@/shared/utils/classNames';
import { FormField } from './FormField';

export interface TextAreaFieldProps extends Omit<ComponentPropsWithRef<'textarea'>, 'id'> {
  label: string;
  /** Shown under the text box and announced with it; replaces the hint while set. */
  error?: string;
  /** Guidance shown under the text box while there is no error, e.g. the characters left. */
  hint?: string;
}

/** A labelled multi-line text box, like `TextField`. */
export function TextAreaField({
  label,
  error,
  hint,
  className,
  rows = 3,
  ...textAreaProps
}: TextAreaFieldProps) {
  return (
    <FormField label={label} error={error} hint={hint} className={className}>
      {(control) => (
        <textarea
          {...control}
          rows={rows}
          className={classNames(control.className, 'resize-y py-2')}
          {...textAreaProps}
        />
      )}
    </FormField>
  );
}
