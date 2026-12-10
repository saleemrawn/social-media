import { useState } from 'react';
import type { ForgotPasswordRequest } from '@odin/shared';
import { useForm } from '@/shared/hooks/useForm';
import type { FormErrors, FormValues } from '@/shared/hooks/useForm';
import { Button, TextField } from '@/shared/ui';
import { forgotPassword } from '../api';
import { AuthLink } from '../components/AuthLink';
import { RecoveryHeading } from '../components/RecoveryHeading';

type Field = keyof ForgotPasswordRequest;

const INITIAL_VALUES: FormValues<Field> = { email: '', username: '' };

/** Presence only, like the API (spec 5.9): a malformed value simply matches no account. */
function validate({ email, username }: FormValues<Field>): FormErrors<Field> {
  return {
    ...(email.trim() === '' && { email: 'Email is required' }),
    ...(username.trim() === '' && { username: 'Username is required' }),
  };
}

/** Requests a reset link (spec 5.9). The answer is the same whether or not an account matches. */
export function ForgotPasswordPage() {
  const [sentMessage, setSentMessage] = useState<string | null>(null);

  async function onSubmit(values: FormValues<Field>): Promise<void> {
    const { message } = await forgotPassword(values);
    setSentMessage(message);
  }

  const form = useForm({ initialValues: INITIAL_VALUES, validate, onSubmit });

  return (
    <section aria-labelledby="forgot-password-heading">
      <RecoveryHeading id="forgot-password-heading">Forgot your password?</RecoveryHeading>
      {sentMessage === null ? (
        <>
          <p className="mb-6 text-sm text-zinc-600 dark:text-zinc-400">
            Enter your account&apos;s email and username, and we&apos;ll email you a link to choose
            a new password.
          </p>
          <form
            noValidate
            className="flex flex-col gap-4"
            onSubmit={(e) => void form.handleSubmit(e)}
          >
            <TextField
              label="Email"
              type="email"
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
              {...form.fieldProps('email')}
            />
            <TextField
              label="Username"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              {...form.fieldProps('username')}
            />
            <Button type="submit" isLoading={form.isSubmitting} className="mt-2">
              Send reset link
            </Button>
          </form>
        </>
      ) : (
        <p
          role="status"
          className="mt-4 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-sm text-zinc-800 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200"
        >
          {sentMessage}
        </p>
      )}
      <p className="mt-6 text-sm text-zinc-600 dark:text-zinc-400">
        <AuthLink to="/login">Back to login</AuthLink>
      </p>
    </section>
  );
}
