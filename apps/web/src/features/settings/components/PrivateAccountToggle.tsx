import { useState } from 'react';
import { Button, Modal, Switch } from '@/shared/ui';
import { usePrivateAccount } from '../hooks/usePrivateAccount';

/**
 * The private account switch (spec 5.4). It saves at once, but going public asks first, since
 * it accepts every pending follow request. Confirming closes the dialog before saving, so a
 * failure toast isn't hidden behind it.
 */
export function PrivateAccountToggle() {
  const { isPrivate, isSaving, setPrivate } = usePrivateAccount();
  const [isConfirming, setIsConfirming] = useState(false);

  function handleChange(next: boolean): void {
    if (next) void setPrivate(true);
    else setIsConfirming(true);
  }

  function confirmPublic(): void {
    setIsConfirming(false);
    void setPrivate(false);
  }

  return (
    <>
      <Switch
        label="Private account"
        description="Only people you approve can see your posts, replies and likes."
        isChecked={isPrivate}
        disabled={isSaving}
        onChange={handleChange}
      />
      <Modal
        isOpen={isConfirming}
        onClose={() => setIsConfirming(false)}
        title="Make your account public?"
      >
        <p className="text-zinc-600 dark:text-zinc-400">
          Anyone will be able to see your posts. Pending follow requests will be accepted.
        </p>
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setIsConfirming(false)}>
            Cancel
          </Button>
          <Button onClick={confirmPublic}>Make public</Button>
        </div>
      </Modal>
    </>
  );
}
