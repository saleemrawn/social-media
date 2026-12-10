import type { LoginRequest } from '@odin/shared';
import { ApiError } from '@/shared/api';
import { useForm } from '@/shared/hooks/useForm';
import type { FormErrors, FormValues } from '@/shared/hooks/useForm';
import { Button, TextField } from '@/shared/ui';
import { useAuth } from '../useAuth';
import { AuthLink } from '../components/AuthLink';
import { FormError } from '../components/FormError';

type Field = keyof LoginRequest;

const INITIAL_VALUES: FormValues<Field> = { identifier: '', password: '' };

/** Presence only, like the API: password rules are not revealed at sign-in. */
function validate({ identifier, password }: FormValues<Field>): FormErrors<Field> {
  return {
    ...(identifier.trim() === '' && { identifier: 'Email or username is required' }),
    ...(password === '' && { password: 'Password is required' }),
  };
}

function formErrorFor(error: unknown): string | null {
  if (!(error instanceof ApiError)) return null;
  if (error.code === 'UNAUTHORIZED') return 'Incorrect email/username or password';
  // B3: redirect to /reactivate instead.
  if (error.code === 'ACCOUNT_DEACTIVATED') return 'This account is deactivated.';
  return null;
}

export function LoginPage() {
  const { login } = useAuth();
  const form = useForm({ initialValues: INITIAL_VALUES, validate, onSubmit: login, formErrorFor });

  return (
    <section aria-labelledby="login-heading">
      <h1 id="login-heading" className="mb-6 text-2xl font-bold">
        Log in to Odin
      </h1>
      <form noValidate className="flex flex-col gap-4" onSubmit={(e) => void form.handleSubmit(e)}>
        <FormError message={form.formError} />
        <TextField
          label="Email or username"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          {...form.fieldProps('identifier')}
        />
        <TextField
          label="Password"
          type="password"
          autoComplete="current-password"
          {...form.fieldProps('password')}
        />
        <Button type="submit" isLoading={form.isSubmitting} className="mt-2">
          Log in
        </Button>
      </form>
      <p className="mt-6 text-sm text-zinc-600 dark:text-zinc-400">
        New to Odin? <AuthLink to="/register">Create an account</AuthLink>
      </p>
    </section>
  );
}
