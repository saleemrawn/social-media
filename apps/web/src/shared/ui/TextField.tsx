import type { ComponentPropsWithRef } from 'react';
import { classNames } from '@/shared/utils/classNames';
import { FormField } from './FormField';

export interface TextFieldProps extends Omit<ComponentPropsWithRef<'input'>, 'id'> {
  label: string;
  /** Shown under the input and announced with it; replaces the hint while set. */
  error?: string;
  /** Guidance shown under the input while there is no error. */
  hint?: string;
}

/** A labelled text input whose error (or hint) is tied to it with `aria-describedby`. */
export function TextField({ label, error, hint, className, ...inputProps }: TextFieldProps) {
  return (
    <FormField label={label} error={error} hint={hint} className={className}>
      {(control) => (
        <input {...control} className={classNames(control.className, 'h-10')} {...inputProps} />
      )}
    </FormField>
  );
}
