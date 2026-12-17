import { Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { PostDTO } from '@odin/shared';
import { Button, Icon, Modal } from '@/shared/ui';
import { deleteCopy } from '../deleteCopy';
import { ACTION_BUTTON_CLASSES, ACTION_ICON_SIZE } from './actionButton';

export interface DeletePostButtonProps {
  post: PostDTO;
  /** The delete is in flight. */
  isPending: boolean;
  onDelete: () => void;
}

/**
 * Deletes the viewer's own post or reply after a confirmation (spec 5.2). Confirming closes the
 * dialog before `onDelete` runs, so a failure toast isn't hidden behind it. While the delete is
 * in flight the button is only `aria-disabled`, so it keeps the focus the dialog gives back.
 */
export function DeletePostButton({ post, isPending, onDelete }: DeletePostButtonProps) {
  const [isConfirming, setIsConfirming] = useState(false);
  const { action } = deleteCopy(post);

  function confirm(): void {
    setIsConfirming(false);
    onDelete();
  }

  return (
    <>
      <button
        type="button"
        aria-label={action}
        title="Delete"
        aria-disabled={isPending}
        onClick={() => {
          if (!isPending) setIsConfirming(true);
        }}
        className={ACTION_BUTTON_CLASSES}
      >
        <Icon icon={Trash2} size={ACTION_ICON_SIZE} />
      </button>
      <Modal isOpen={isConfirming} onClose={() => setIsConfirming(false)} title={`${action}?`}>
        <p className="text-base text-ink-muted">
          This can’t be undone. Any replies will stay visible.
        </p>
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setIsConfirming(false)}>
            Cancel
          </Button>
          <Button variant="danger" onClick={confirm}>
            Delete
          </Button>
        </div>
      </Modal>
    </>
  );
}
