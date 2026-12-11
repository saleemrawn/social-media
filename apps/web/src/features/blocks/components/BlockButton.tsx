import { Ban } from 'lucide-react';
import { useState } from 'react';
import { Button, Icon, Modal } from '@/shared/ui';

const BUTTON_ICON_SIZE = 16;

export interface BlockButtonProps {
  username: string;
  /** Whether the viewer blocks the user: the button then unblocks. */
  isBlocking: boolean;
  /** A block or unblock is in flight. */
  isPending: boolean;
  onBlock: () => void;
  onUnblock: () => void;
}

/**
 * Block a user after a confirmation, or unblock them straight away (spec 5.5). Confirming
 * closes the dialog before `onBlock` runs, so a failure toast isn't hidden behind it.
 */
export function BlockButton({
  username,
  isBlocking,
  isPending,
  onBlock,
  onUnblock,
}: BlockButtonProps) {
  const [isConfirming, setIsConfirming] = useState(false);

  if (isBlocking) {
    return (
      <Button variant="secondary" size="sm" isLoading={isPending} onClick={onUnblock}>
        Unblock
      </Button>
    );
  }

  function confirm(): void {
    setIsConfirming(false);
    onBlock();
  }

  return (
    <>
      <Button
        variant="secondary"
        size="icon"
        aria-label={`Block @${username}`}
        title="Block"
        disabled={isPending}
        onClick={() => setIsConfirming(true)}
      >
        <Icon icon={Ban} size={BUTTON_ICON_SIZE} />
      </Button>
      <Modal
        isOpen={isConfirming}
        onClose={() => setIsConfirming(false)}
        title={`Block @${username}?`}
      >
        <p className="text-zinc-600 dark:text-zinc-400">
          You won’t see their posts, and they won’t be able to interact with you.
        </p>
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setIsConfirming(false)}>
            Cancel
          </Button>
          <Button variant="danger" onClick={confirm}>
            Block
          </Button>
        </div>
      </Modal>
    </>
  );
}
