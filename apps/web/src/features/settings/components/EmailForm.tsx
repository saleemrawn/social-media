import { normalizeEmail, validateEmail } from '@odin/shared';
import { useCurrentUser } from '@/features/auth';
import { updateSessionUser } from '@/shared/api';
import { useForm } from '@/shared/hooks/useForm';
import type { FormErrors, FormValues } from '@/shared/hooks/useForm';
import { Button, notify, TextField } from '@/shared/ui';
import { changeEmail } from '../api';
import { currentPasswordError } from '../validation';

type Field = 'email' | 'currentPassword';

const EMPTY: FormValues<Field> = Object.freeze({ email: '', currentPassword: '' });

/** Cancel clears a pending change, so the current address is refused here rather than sent. */
function validateFor(currentEmail: string) {
  return ({ email, currentPassword }: FormValues<Field>): FormErrors<Field> => {
    const emailError =
      validateEmail(email) ??
      (normalizeEmail(email) === currentEmail ? 'This is already your email' : null);
    const passwordError = currentPasswordError(currentPassword);
    return {
      ...(emailError !== null && { email: emailError }),
      ...(passwordError !== null && { currentPassword: passwordError }),
    };
  };
}

/**
 * A new address (spec 5.10). An unverified one is replaced at once; a verified one waits as
 * pending until its link is opened. Either way the session's user takes the API's answer.
 */
export function EmailForm() {
  const { email } = useCurrentUser();

  async function onSubmit(values: FormValues<Field>): Promise<void> {
    const status = await changeEmail(values);
    updateSessionUser(status);
    form.reset(EMPTY);
    notify.success(`Verification email sent to ${status.pendingEmail ?? status.email}`);
  }

  const form = useForm<Field>({
    initialValues: EMPTY,
    validate: validateFor(email),
    onSubmit,
  });

  return (
    <form
      noValidate
      aria-label="Email"
      className="flex flex-col gap-4"
      onSubmit={(event) => void form.handleSubmit(event)}
    >
      <TextField
        label="New email"
        type="email"
        autoComplete="email"
        autoCapitalize="none"
        spellCheck={false}
        {...form.fieldProps('email')}
      />
      <TextField
        label="Current password"
        type="password"
        autoComplete="current-password"
        {...form.fieldProps('currentPassword')}
      />
      <Button type="submit" isLoading={form.isSubmitting} className="self-end">
        Change email
      </Button>
    </form>
  );
}
