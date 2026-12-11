import { normalizeUsername, validateUsername } from '@odin/shared';
import { useCurrentUser } from '@/features/auth';
import { updateSessionUser } from '@/shared/api';
import { useForm } from '@/shared/hooks/useForm';
import type { FormErrors, FormValues } from '@/shared/hooks/useForm';
import { Button, notify, TextField } from '@/shared/ui';
import { changeUsername } from '../api';
import { currentPasswordError } from '../validation';

type Field = 'username' | 'currentPassword';

function validateFor(currentUsername: string) {
  return ({ username, currentPassword }: FormValues<Field>): FormErrors<Field> => {
    const usernameError =
      validateUsername(username) ??
      (normalizeUsername(username) === currentUsername ? 'This is already your username' : null);
    const passwordError = currentPasswordError(currentPassword);
    return {
      ...(usernameError !== null && { username: usernameError }),
      ...(passwordError !== null && { currentPassword: passwordError }),
    };
  };
}

/**
 * The username (spec 5.8), filled in with the current one. A change frees the old name at once,
 * and the session's user takes the new one, so the Profile link and the account block follow.
 */
export function UsernameForm() {
  const { username } = useCurrentUser();

  async function onSubmit(values: FormValues<Field>): Promise<void> {
    const user = await changeUsername(values);
    updateSessionUser(user);
    form.reset({ username: user.username, currentPassword: '' });
    notify.success('Username changed');
  }

  const form = useForm<Field>({
    initialValues: { username, currentPassword: '' },
    validate: validateFor(username),
    onSubmit,
  });

  return (
    <form
      noValidate
      aria-label="Username"
      className="flex flex-col gap-4"
      onSubmit={(event) => void form.handleSubmit(event)}
    >
      <TextField
        label="Username"
        autoComplete="username"
        autoCapitalize="none"
        spellCheck={false}
        {...form.fieldProps('username')}
      />
      <TextField
        label="Current password"
        type="password"
        autoComplete="current-password"
        {...form.fieldProps('currentPassword')}
      />
      <Button type="submit" isLoading={form.isSubmitting} className="self-end">
        Save
      </Button>
    </form>
  );
}
