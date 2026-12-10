import { X } from 'lucide-react';
import { useEffect, useId, useRef } from 'react';
import type { MouseEvent, ReactNode, SyntheticEvent } from 'react';
import { Icon } from './Icon';

export interface ModalProps {
  isOpen: boolean;
  /** Called on Escape, a backdrop click or the close button. The parent decides to close. */
  onClose: () => void;
  title: string;
  children: ReactNode;
}

/**
 * A modal on the native <dialog>: the browser handles the focus trap, inert background and
 * top layer. `isOpen` drives `showModal()` / `close()`; the content mounts only while open,
 * so forms inside start fresh each time.
 */
export function Modal({ isOpen, onClose, title, children }: ModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (isOpen && !dialog.open) dialog.showModal();
    if (!isOpen && dialog.open) dialog.close();
  }, [isOpen]);

  // Escape fires `cancel`; keep the dialog open until the parent flips `isOpen`.
  const handleCancel = (event: SyntheticEvent<HTMLDialogElement>) => {
    event.preventDefault();
    onClose();
  };

  // The content fills the dialog, so a click whose target is the dialog itself hit the backdrop.
  const handleClick = (event: MouseEvent<HTMLDialogElement>) => {
    if (event.target === event.currentTarget) onClose();
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={handleCancel}
      onClick={handleClick}
      className={
        'm-auto w-full max-w-md rounded-2xl bg-white p-0 text-zinc-900 shadow-xl ' +
        'backdrop:bg-black/50 dark:bg-zinc-900 dark:text-zinc-100'
      }
    >
      {isOpen && (
        <div className="p-6">
          <div className="mb-4 flex items-center justify-between gap-4">
            <h2 id={titleId} className="text-lg font-bold">
              {title}
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className={
                'rounded-full p-1.5 text-zinc-500 hover:bg-zinc-100 focus-visible:outline-2 ' +
                'focus-visible:outline-sky-600 dark:text-zinc-400 dark:hover:bg-zinc-800'
              }
            >
              <Icon icon={X} />
            </button>
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
}
