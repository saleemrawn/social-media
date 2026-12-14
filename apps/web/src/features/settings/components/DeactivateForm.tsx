import { useRef, useState } from 'react';
import type { DeactivateRequest } from '@odin/shared';
import { setSession } from '@/shared/api';
import { useForm } from '@/shared/hooks/useForm';
import type { FormErrors, FormValues } from '@/shared/hooks/useForm';
import { Button, Modal, notify, TextField } from '@/shared/ui';
import { deactivateAccount } from '../api';
import { currentPasswordError } from '../validation';

type Field = keyof DeactivateRequest;

const EMPTY: FormValues<Field> = Object.freeze({ currentPassword: '' });

function validate(values: FormValues<Field>): FormErrors<Field> {
  const currentPassword = currentPasswordError(values.currentPassword);
  return currentPassword === null ? {} : { currentPassword };
}

/**
 * Deactivation (spec 5.8). A checked submit first asks in a dialog; confirming closes it and
 * submits the form again, so a server error lands on the field like in the other forms. The API
 * signs every session out, so success clears this tab's session and `RequireAuth` sends it to
 * /login. The revoked refresh cookie is cleared by the next refresh's `401`.
 */
export function DeactivateForm() {
  const formRef = useRef<HTMLFormElement>(null);
  const isConfirmedRef = useRef(false);
  const [isConfirming, setIsConfirming] = useState(false);

  async function onSubmit({ currentPassword }: FormValues<Field>): Promise<void> {
    if (!isConfirmedRef.current) {
      setIsConfirming(true);
      return;
    }
    isConfirmedRef.current = false;
    await deactivateAccount({ currentPassword });
    setSession(null);
    notify.success('Account deactivated');
  }

  function confirm(): void {
    setIsConfirming(false);
    isConfirmedRef.current = true;
    formRef.current?.requestSubmit();
  }

  const form = useForm<Field>({ initialValues: EMPTY, validate, onSubmit });

  return (
    <>
      <p className="text-zinc-600 dark:text-zinc-400">
        Your profile, posts, replies and likes will be hidden from everyone, and you’ll be signed
        out everywhere. Your username stays reserved. To come back, log in and reactivate your
        account.
      </p>
      <form
        ref={formRef}
        noValidate
        aria-label="Deactivate"
        className="flex flex-col gap-4"
        onSubmit={(event) => void form.handleSubmit(event)}
      >
        <TextField
          label="Current password"
          type="password"
          autoComplete="current-password"
          {...form.fieldProps('currentPassword')}
        />
        <Button type="submit" variant="danger" isLoading={form.isSubmitting} className="self-end">
          Deactivate account
        </Button>
      </form>
      <Modal
        isOpen={isConfirming}
        onClose={() => setIsConfirming(false)}
        title="Deactivate your account?"
      >
        <p className="text-zinc-600 dark:text-zinc-400">
          You’ll be signed out on every device. You can reactivate by logging in again.
        </p>
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setIsConfirming(false)}>
            Cancel
          </Button>
          <Button variant="danger" onClick={confirm}>
            Deactivate
          </Button>
        </div>
      </Modal>
    </>
  );
}
