import {
  PASSWORD_HINT,
  validateDisplayName,
  validateEmail,
  validatePassword,
  validateUsername,
} from '@odin/shared';
import type { RegisterRequest } from '@odin/shared';
import { useForm } from '@/shared/hooks/useForm';
import type { FormErrors, FormValues } from '@/shared/hooks/useForm';
import { Button, TextField } from '@/shared/ui';
import { useAuth } from '../useAuth';
import { AuthLink } from '../components/AuthLink';

type Field = keyof RegisterRequest;

const INITIAL_VALUES: FormValues<Field> = {
  username: '',
  displayName: '',
  email: '',
  password: '',
};

const VALIDATORS: Readonly<Record<Field, (value: string) => string | null>> = {
  username: validateUsername,
  displayName: validateDisplayName,
  email: validateEmail,
  password: validatePassword,
};

/** The same rules as the API (packages/shared); the server still has the last word. */
function validate(values: FormValues<Field>): FormErrors<Field> {
  return (Object.keys(VALIDATORS) as Field[]).reduce<FormErrors<Field>>((errors, field) => {
    const message = VALIDATORS[field](values[field]);
    return message === null ? errors : { ...errors, [field]: message };
  }, {});
}

export function RegisterPage() {
  const { register } = useAuth();
  const form = useForm({ initialValues: INITIAL_VALUES, validate, onSubmit: register });

  return (
    <section aria-labelledby="register-heading">
      <h1 id="register-heading" className="mb-6 text-2xl font-extrabold tracking-[-0.03em]">
        Create your account
      </h1>
      <form noValidate className="flex flex-col gap-4" onSubmit={(e) => void form.handleSubmit(e)}>
        <TextField
          label="Username"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          hint="Letters, numbers and underscores"
          {...form.fieldProps('username')}
        />
        <TextField label="Display name" autoComplete="name" {...form.fieldProps('displayName')} />
        <TextField label="Email" type="email" autoComplete="email" {...form.fieldProps('email')} />
        <TextField
          label="Password"
          type="password"
          autoComplete="new-password"
          hint={PASSWORD_HINT}
          {...form.fieldProps('password')}
        />
        <Button type="submit" isLoading={form.isSubmitting} className="mt-2">
          Create account
        </Button>
      </form>
      <p className="mt-6 text-sm text-ink-muted">
        Already have an account? <AuthLink to="/login">Log in</AuthLink>
      </p>
    </section>
  );
}
