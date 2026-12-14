import { PASSWORD_HINT, validateNewPassword, validatePasswordConfirmation } from '@odin/shared';
import type { ChangePasswordRequest } from '@odin/shared';
import { setSession } from '@/shared/api';
import { useForm } from '@/shared/hooks/useForm';
import type { FormErrors, FormValues } from '@/shared/hooks/useForm';
import { Button, notify, TextField } from '@/shared/ui';
import { changePassword } from '../api';
import { currentPasswordError } from '../validation';

type Field = keyof ChangePasswordRequest | 'confirmPassword';

const EMPTY: FormValues<Field> = Object.freeze({
  currentPassword: '',
  newPassword: '',
  confirmPassword: '',
});

function validate(values: FormValues<Field>): FormErrors<Field> {
  const currentPassword = currentPasswordError(values.currentPassword);
  const newPassword = validateNewPassword(values.newPassword, values.currentPassword);
  const confirmPassword = validatePasswordConfirmation(values.newPassword, values.confirmPassword);
  return {
    ...(currentPassword !== null && { currentPassword }),
    ...(newPassword !== null && { newPassword }),
    ...(confirmPassword !== null && { confirmPassword }),
  };
}

/**
 * The password (spec 5.8). The API signs every session out and answers with a new one for this
 * tab, which takes its place; the request holds the refresh lock until then (`changePassword`).
 */
export function PasswordForm() {
  async function onSubmit({ currentPassword, newPassword }: FormValues<Field>): Promise<void> {
    setSession(await changePassword({ currentPassword, newPassword }));
    form.reset(EMPTY);
    notify.success('Password changed. Other devices were signed out');
  }

  const form = useForm<Field>({ initialValues: EMPTY, validate, onSubmit });

  return (
    <form
      noValidate
      aria-label="Password"
      className="flex flex-col gap-4"
      onSubmit={(event) => void form.handleSubmit(event)}
    >
      <TextField
        label="Current password"
        type="password"
        autoComplete="current-password"
        {...form.fieldProps('currentPassword')}
      />
      <TextField
        label="New password"
        type="password"
        autoComplete="new-password"
        hint={`${PASSWORD_HINT}, different from your current one`}
        {...form.fieldProps('newPassword')}
      />
      <TextField
        label="Confirm new password"
        type="password"
        autoComplete="new-password"
        {...form.fieldProps('confirmPassword')}
      />
      <Button type="submit" isLoading={form.isSubmitting} className="self-end">
        Change password
      </Button>
    </form>
  );
}
