import { Check, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { FOCUS_RING, Icon } from '@/shared/ui';
import { classNames } from '@/shared/utils/classNames';
import type { ComposerImage } from '../hooks/useComposerImages';
import { AltTextModal } from './AltTextModal';

/** A dark pill over the thumbnail, legible on any image in either theme. */
const OVERLAY_BUTTON = classNames(
  'absolute inline-flex items-center justify-center gap-1 rounded-full bg-raven/75 text-snow',
  'transition-colors hover:bg-raven disabled:cursor-not-allowed disabled:opacity-50',
  FOCUS_RING,
);
const REMOVE_ICON_SIZE = 16;
const CHECK_ICON_SIZE = 12;

export interface ComposerImagesProps {
  images: readonly ComposerImage[];
  /** About the images, e.g. a file that was refused; shown below them. */
  error: string | null;
  errorId: string;
  /** While the post is being sent: nothing can change. */
  isDisabled: boolean;
  onRemove: (key: string) => void;
  onDescribe: (key: string, alt: string) => void;
}

/**
 * The images of the post being written or edited (spec section 11): a thumbnail each, with
 * "Remove image N" and an Alt button that opens the description dialog. A described image's
 * thumbnail carries its alt text and a check on its Alt button. An error about them shows below.
 */
export function ComposerImages({
  images,
  error,
  errorId,
  isDisabled,
  onRemove,
  onDescribe,
}: ComposerImagesProps) {
  const [describing, setDescribing] = useState<string | null>(null);
  const returnFocusTo = useRef<HTMLElement | null>(null);

  // Once the dialog has closed (the Modal's own effect runs first), focus goes back to the Alt
  // button that opened it.
  useEffect(() => {
    if (describing !== null) return;
    returnFocusTo.current?.focus();
    returnFocusTo.current = null;
  }, [describing]);

  const index = images.findIndex((image) => image.key === describing);

  return (
    <>
      {images.length > 0 && (
        <ul aria-label="Attached images" className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {images.map((image, position) => (
            <li
              key={image.key}
              className="relative aspect-square overflow-hidden rounded-xl border border-line bg-canvas"
            >
              <img src={image.previewUrl} alt={image.alt} className="size-full object-cover" />
              <button
                type="button"
                aria-label={`Remove image ${position + 1}`}
                disabled={isDisabled}
                onClick={() => onRemove(image.key)}
                className={classNames(OVERLAY_BUTTON, 'top-1.5 right-1.5 size-7')}
              >
                <Icon icon={X} size={REMOVE_ICON_SIZE} />
              </button>
              <button
                type="button"
                aria-label={`Alt text for image ${position + 1}`}
                disabled={isDisabled}
                onClick={(event) => {
                  returnFocusTo.current = event.currentTarget;
                  setDescribing(image.key);
                }}
                className={classNames(
                  OVERLAY_BUTTON,
                  'bottom-1.5 left-1.5 px-2 py-0.5 text-xs font-semibold',
                )}
              >
                {image.alt !== '' && <Icon icon={Check} size={CHECK_ICON_SIZE} />}
                Alt
              </button>
            </li>
          ))}
        </ul>
      )}
      {error !== null && (
        <p id={errorId} role="alert" className="mt-2 text-sm text-danger">
          {error}
        </p>
      )}
      <AltTextModal
        image={images[index] ?? null}
        number={index + 1}
        onSave={(alt) => {
          if (describing !== null) onDescribe(describing, alt);
          setDescribing(null);
        }}
        onClose={() => setDescribing(null)}
      />
    </>
  );
}
