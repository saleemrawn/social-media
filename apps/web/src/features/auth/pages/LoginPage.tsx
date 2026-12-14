import { useLocation, useNavigate } from 'react-router';
import type { LoginRequest } from '@odin/shared';
import { ApiError } from '@/shared/api';
import { useForm } from '@/shared/hooks/useForm';
import type { FormErrors, FormValues } from '@/shared/hooks/useForm';
import { Button, TextField } from '@/shared/ui';
import { useAuth } from '../useAuth';
import { AuthLink } from '../components/AuthLink';
import { FormError } from '../components/FormError';
import { fromState } from '../redirect';
import type { ReactivateState } from '../redirect';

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
  return null;
}

function isDeactivated(error: unknown): boolean {
  return error instanceof ApiError && error.code === 'ACCOUNT_DEACTIVATED';
}

/** Usernames can't contain `@`, so an identifier with one is an email worth prefilling. */
function emailFrom(identifier: string): string | undefined {
  const trimmed = identifier.trim();
  return trimmed.includes('@') ? trimmed : undefined;
}

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const state: unknown = useLocation().state;

  /** A deactivated account can only come back through /reactivate (spec 5.8). */
  async function onSubmit(values: FormValues<Field>): Promise<void> {
    try {
      await login(values);
    } catch (error) {
      if (!isDeactivated(error)) throw error;
      const email = emailFrom(values.identifier);
      const next: ReactivateState = { ...fromState(state), ...(email && { email }) };
      await navigate('/reactivate', { state: next });
    }
  }

  const form = useForm({ initialValues: INITIAL_VALUES, validate, onSubmit, formErrorFor });

  return (
    <section aria-labelledby="login-heading">
      <h1 id="login-heading" className="mb-6 text-2xl font-extrabold tracking-[-0.03em]">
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
        <p className="-mt-2 text-sm">
          <AuthLink to="/forgot-password">Forgot password?</AuthLink>
        </p>
        <Button type="submit" isLoading={form.isSubmitting} className="mt-2">
          Log in
        </Button>
      </form>
      <p className="mt-6 text-sm text-ink-muted">
        New to Odin? <AuthLink to="/register">Create an account</AuthLink>
      </p>
    </section>
  );
}
