import { useLocation } from 'react-router';
import { PASSWORD_HINT, validateNewPassword, validatePasswordConfirmation } from '@odin/shared';
import type { ReactivateRequest } from '@odin/shared';
import { ApiError } from '@/shared/api';
import { useForm } from '@/shared/hooks/useForm';
import type { FormErrors, FormValues } from '@/shared/hooks/useForm';
import { Button, notify, TextField } from '@/shared/ui';
import { useAuth } from '../useAuth';
import { AuthLink } from '../components/AuthLink';
import { FormError } from '../components/FormError';
import { prefilledEmail } from '../redirect';

type Field = keyof ReactivateRequest | 'confirmPassword';

/**
 * Email and current password are checked for presence only, like the API (spec 5.8): a wrong
 * or malformed one gets the generic 401. The confirmation is the client's own check.
 */
function validate(values: FormValues<Field>): FormErrors<Field> {
  const newPassword = validateNewPassword(values.newPassword, values.currentPassword);
  const confirmPassword = validatePasswordConfirmation(values.newPassword, values.confirmPassword);
  return {
    ...(values.email.trim() === '' && { email: 'Email is required' }),
    ...(values.currentPassword === '' && { currentPassword: 'Current password is required' }),
    ...(newPassword && { newPassword }),
    ...(confirmPassword && { confirmPassword }),
  };
}

function formErrorFor(error: unknown): string | null {
  return error instanceof ApiError && error.code === 'UNAUTHORIZED'
    ? 'Incorrect email or password'
    : null;
}

/** Restores a deactivated account with a new password (spec 5.8), then signs it in. */
export function ReactivatePage() {
  const { reactivate } = useAuth();
  const state: unknown = useLocation().state;

  async function onSubmit({ email, currentPassword, newPassword }: FormValues<Field>) {
    // Signing in makes PublicOnlyRoute send the user where they were headed.
    await reactivate({ email, currentPassword, newPassword });
    notify.success('Welcome back — your account is reactivated');
  }

  const form = useForm<Field>({
    initialValues: {
      email: prefilledEmail(state),
      currentPassword: '',
      newPassword: '',
      confirmPassword: '',
    },
    validate,
    onSubmit,
    formErrorFor,
  });

  return (
    <section aria-labelledby="reactivate-heading">
      <h1 id="reactivate-heading" className="mb-2 text-2xl font-bold">
        Reactivate your account
      </h1>
      <p className="mb-6 text-sm text-zinc-600 dark:text-zinc-400">
        Your account is deactivated. Choose a new password to bring it back.
      </p>
      <form noValidate className="flex flex-col gap-4" onSubmit={(e) => void form.handleSubmit(e)}>
        <FormError message={form.formError} />
        <TextField
          label="Email"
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
        <Button type="submit" isLoading={form.isSubmitting} className="mt-2">
          Reactivate account
        </Button>
      </form>
      <p className="mt-6 text-sm text-zinc-600 dark:text-zinc-400">
        <AuthLink to="/login">Back to login</AuthLink>
      </p>
    </section>
  );
}
