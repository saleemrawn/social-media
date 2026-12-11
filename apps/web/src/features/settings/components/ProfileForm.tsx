import { BIO_MAX_LENGTH, codePointLength, validateBio, validateDisplayName } from '@odin/shared';
import type { Me } from '@odin/shared';
import { toCurrentUser } from '@/features/auth';
import { updateSessionUser } from '@/shared/api';
import { useForm } from '@/shared/hooks/useForm';
import type { FormErrors, FormValues } from '@/shared/hooks/useForm';
import { Button, notify, TextAreaField, TextField } from '@/shared/ui';
import { updateProfile } from '../api';

type Field = 'displayName' | 'bio';

function validate({ displayName, bio }: FormValues<Field>): FormErrors<Field> {
  const displayNameError = validateDisplayName(displayName);
  const bioError = validateBio(bio);
  return {
    ...(displayNameError !== null && { displayName: displayNameError }),
    ...(bioError !== null && { bio: bioError }),
  };
}

/** Counted as the API counts: trimmed, in code points. */
function charactersLeft(bio: string): string {
  return `${BIO_MAX_LENGTH - codePointLength(bio.trim())} characters left`;
}

export interface ProfileFormProps {
  /** The saved profile, from `GET /me`. */
  me: Me;
}

/**
 * The display name and bio (spec 5.8). A save updates the session's user, so the account
 * block follows, and puts the saved (trimmed) values back in the form.
 */
export function ProfileForm({ me }: ProfileFormProps) {
  async function onSubmit(values: FormValues<Field>): Promise<void> {
    const saved = await updateProfile(values);
    updateSessionUser(toCurrentUser(saved));
    form.reset({ displayName: saved.displayName, bio: saved.bio });
    notify.success('Profile saved');
  }

  const form = useForm<Field>({
    initialValues: { displayName: me.displayName, bio: me.bio },
    validate,
    onSubmit,
  });

  return (
    <form
      noValidate
      aria-label="Profile"
      className="flex flex-col gap-4"
      onSubmit={(event) => void form.handleSubmit(event)}
    >
      <TextField label="Display name" autoComplete="name" {...form.fieldProps('displayName')} />
      <TextAreaField
        label="Bio"
        hint={charactersLeft(form.values.bio)}
        {...form.fieldProps('bio')}
      />
      <Button type="submit" isLoading={form.isSubmitting} className="self-end">
        Save
      </Button>
    </form>
  );
}
