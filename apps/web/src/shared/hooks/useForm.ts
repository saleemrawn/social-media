import { useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { fieldErrors } from '@/shared/api/errors';
import { notify } from '@/shared/ui/toast';

export type FormValues<F extends string> = Readonly<Record<F, string>>;
export type FormErrors<F extends string> = Readonly<Partial<Record<F, string>>>;

export interface UseFormOptions<F extends string> {
  initialValues: FormValues<F>;
  /** Client-side checks (spec section 11: the shared validators); an empty object means valid. */
  validate: (values: FormValues<F>) => FormErrors<F>;
  onSubmit: (values: FormValues<F>) => Promise<void>;
  /**
   * A failure that isn't about one field: return a message to show inline above the form,
   * or null to show it as a toast (`notify.fromApiError`), the default.
   */
  formErrorFor?: (error: unknown) => string | null;
}

export interface FieldProps {
  name: string;
  value: string;
  error: string | undefined;
  onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => void;
}

/**
 * State for a small form of text fields: values, per-field errors (client checks first, then
 * the server's `VALIDATION_ERROR` / `CONFLICT` details, since the server stays the source of
 * truth), a form-level error and the submitting flag.
 */
export function useForm<F extends string>({
  initialValues,
  validate,
  onSubmit,
  formErrorFor = () => null,
}: UseFormOptions<F>) {
  const [values, setValues] = useState<FormValues<F>>(initialValues);
  const [errors, setErrors] = useState<FormErrors<F>>(() => ({}) as FormErrors<F>);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const fields = Object.keys(initialValues) as F[];

  function fieldProps(name: F): FieldProps {
    return {
      name,
      value: values[name],
      error: errors[name],
      onChange: (event) => {
        const { value } = event.target;
        setValues((current) => ({ ...current, [name]: value }));
        setErrors((current) => ({ ...current, [name]: undefined }));
      },
    };
  }

  function showErrors(form: HTMLFormElement, next: FormErrors<F>): boolean {
    const firstInvalid = fields.find((field) => next[field] !== undefined);
    if (firstInvalid === undefined) return false;
    setErrors(next);
    const input = form.elements.namedItem(firstInvalid);
    if (input instanceof HTMLElement) input.focus();
    return true;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const form = event.currentTarget;
    setFormError(null);
    if (showErrors(form, validate(values))) return;

    setIsSubmitting(true);
    try {
      await onSubmit(values);
    } catch (error) {
      const serverErrors = pick(fieldErrors(error), fields);
      if (showErrors(form, serverErrors)) return;
      const message = formErrorFor(error);
      if (message === null) notify.fromApiError(error);
      else setFormError(message);
    } finally {
      setIsSubmitting(false);
    }
  }

  /** Replaces the values (e.g. with what the server saved) and clears every error. */
  function reset(nextValues: FormValues<F>): void {
    setValues(nextValues);
    setErrors({} as FormErrors<F>);
    setFormError(null);
  }

  return { values, errors, formError, isSubmitting, fieldProps, handleSubmit, reset };
}

/** Only the errors for this form's fields; details for anything else are ignored. */
function pick<F extends string>(all: Readonly<Record<string, string>>, fields: readonly F[]) {
  return fields.reduce<Partial<Record<F, string>>>(
    (picked, field) => (field in all ? { ...picked, [field]: all[field] } : picked),
    {},
  );
}
