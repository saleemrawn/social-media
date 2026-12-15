import { X } from 'lucide-react';
import { useEffect, useId, useRef } from 'react';
import type { MouseEvent, ReactNode, SyntheticEvent } from 'react';
import { classNames } from '@/shared/utils/classNames';
import { Icon } from './Icon';
import { FOCUS_RING } from './styles';

/** `md` for forms and confirmations; `lg` for an image. */
export type ModalSize = 'md' | 'lg';

const SIZE_CLASSES: Readonly<Record<ModalSize, string>> = {
  md: 'max-w-md',
  lg: 'max-w-3xl',
};

export interface ModalProps {
  isOpen: boolean;
  /** Called on Escape, a backdrop click or the close button. The parent decides to close. */
  onClose: () => void;
  title: string;
  children: ReactNode;
  size?: ModalSize;
}

/**
 * A modal on the native <dialog>: the browser handles the focus trap, inert background and
 * top layer. `isOpen` drives `showModal()` / `close()`; the content mounts only while open,
 * so forms inside start fresh each time.
 */
export function Modal({ isOpen, onClose, title, children, size = 'md' }: ModalProps) {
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
      className={classNames(
        'm-auto w-full rounded-3xl bg-surface p-0 text-ink shadow-xl backdrop:bg-raven/60',
        SIZE_CLASSES[size],
      )}
    >
      {isOpen && (
        <div className="p-6">
          <div className="mb-4 flex items-center justify-between gap-4">
            <h2 id={titleId} className="text-lg font-bold tracking-[-0.02em]">
              {title}
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className={classNames('rounded-full p-1.5 text-ink-muted hover:bg-ink/5', FOCUS_RING)}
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
