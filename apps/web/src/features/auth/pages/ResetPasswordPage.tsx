import { useState } from 'react';
import { useNavigate } from 'react-router';
import { PASSWORD_HINT, validatePassword, validatePasswordConfirmation } from '@odin/shared';
import { ApiError } from '@/shared/api';
import { useForm } from '@/shared/hooks/useForm';
import type { FormErrors, FormValues } from '@/shared/hooks/useForm';
import { Button, notify, TextField } from '@/shared/ui';
import { resetPassword } from '../api';
import { AuthLink } from '../components/AuthLink';
import { FormError } from '../components/FormError';
import { RecoveryHeading } from '../components/RecoveryHeading';
import { useLinkToken } from '../useLinkToken';

type Field = 'newPassword' | 'confirmPassword';

const INITIAL_VALUES: FormValues<Field> = { newPassword: '', confirmPassword: '' };

/** The user has forgotten the current password, so only the normal rules apply (spec 5.9). */
function validate({ newPassword, confirmPassword }: FormValues<Field>): FormErrors<Field> {
  const newPasswordError = validatePassword(newPassword);
  const confirmPasswordError = validatePasswordConfirmation(newPassword, confirmPassword);
  return {
    ...(newPasswordError && { newPassword: newPasswordError }),
    ...(confirmPasswordError && { confirmPassword: confirmPasswordError }),
  };
}

function isInvalidToken(error: unknown): boolean {
  return error instanceof ApiError && error.code === 'INVALID_RESET_TOKEN';
}

/** Sets a new password with the token from a reset link (spec 5.9); the user then logs in. */
export function ResetPasswordPage() {
  const token = useLinkToken();
  const [isLinkRejected, setIsLinkRejected] = useState(false);
  const navigate = useNavigate();

  async function onSubmit({ newPassword }: FormValues<Field>): Promise<void> {
    if (token === null) return;
    try {
      await resetPassword({ token, newPassword });
    } catch (error) {
      if (!isInvalidToken(error)) throw error;
      setIsLinkRejected(true);
      return;
    }
    notify.success('Password reset — log in with your new password');
    await navigate('/login', { replace: true });
  }

  const form = useForm({ initialValues: INITIAL_VALUES, validate, onSubmit });
  const isLinkUsable = token !== null && !isLinkRejected;

  return (
    <section aria-labelledby="reset-password-heading">
      <RecoveryHeading id="reset-password-heading">Choose a new password</RecoveryHeading>
      {isLinkUsable ? (
        <form
          noValidate
          className="mt-6 flex flex-col gap-4"
          onSubmit={(e) => void form.handleSubmit(e)}
        >
          <TextField
            label="New password"
            type="password"
            autoComplete="new-password"
            hint={PASSWORD_HINT}
            {...form.fieldProps('newPassword')}
          />
          <TextField
            label="Confirm new password"
            type="password"
            autoComplete="new-password"
            {...form.fieldProps('confirmPassword')}
          />
          <Button type="submit" isLoading={form.isSubmitting} className="mt-2">
            Reset password
          </Button>
        </form>
      ) : (
        <div className="mt-4 flex flex-col gap-4">
          <FormError message="This reset link is invalid or has expired." />
          <p className="text-sm">
            <AuthLink to="/forgot-password">Request a new link</AuthLink>
          </p>
        </div>
      )}
      <p className="mt-6 text-sm text-zinc-600 dark:text-zinc-400">
        <AuthLink to="/login">Back to login</AuthLink>
      </p>
    </section>
  );
}
