import { useEffect, useRef, useState } from 'react';
import type { PostImageDTO } from '@odin/shared';
import { Modal } from '@/shared/ui';
import { classNames } from '@/shared/utils/classNames';
import { plural } from '@/shared/utils/plural';

/** Inside the rounded frame an outer focus ring would be clipped, so this one sits inset. */
const INSET_FOCUS_RING =
  'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent';

/** The grid for each image count (spec section 11). One image keeps its own shape. */
const GRID_CLASSES: Readonly<Record<number, string>> = {
  1: 'grid-cols-1',
  2: 'aspect-video grid-cols-2',
  3: 'aspect-video grid-cols-2 grid-rows-2',
  4: 'aspect-video grid-cols-2 grid-rows-2',
};

function cellClasses(count: number, index: number): string {
  // Three images: the first fills the left column, the other two stack on the right.
  return classNames(
    'block min-h-0 overflow-hidden bg-canvas',
    count === 3 && index === 0 && 'row-span-2',
    INSET_FOCUS_RING,
  );
}

function buttonLabel(image: PostImageDTO, number: number): string {
  return image.alt === '' ? `View image ${number}` : `View image ${number}: ${image.alt}`;
}

interface ImageViewerProps {
  images: readonly PostImageDTO[];
  /** The image shown, or null while closed. */
  index: number | null;
  onClose: () => void;
}

/** One image at full size in a dialog, fitted to the screen, with its alt text below. */
function ImageViewer({ images, index, onClose }: ImageViewerProps) {
  const image = index === null ? undefined : images[index];
  return (
    <Modal
      isOpen={image !== undefined}
      onClose={onClose}
      size="lg"
      title={`Image ${(index ?? 0) + 1} of ${images.length}`}
    >
      {image && (
        <figure>
          <img
            src={image.url}
            alt={image.alt}
            width={image.width}
            height={image.height}
            className="mx-auto max-h-[70vh] w-auto rounded-xl bg-canvas object-contain"
          />
          {image.alt !== '' && (
            <figcaption>
              <p className="mt-3 text-sm whitespace-pre-wrap text-ink-muted">{image.alt}</p>
            </figcaption>
          )}
        </figure>
      )}
    </Modal>
  );
}

export interface PostImagesProps {
  images: readonly PostImageDTO[];
}

/**
 * A post's images (spec section 11): 1 keeps its shape (capped in height), 2 side by side, 3 as
 * one tall and two stacked, 4 in a 2×2 grid. Each loads lazily into the space its size reserves,
 * and opens at full size in a dialog.
 */
export function PostImages({ images }: PostImagesProps) {
  const [viewing, setViewing] = useState<number | null>(null);
  const returnFocusTo = useRef<HTMLElement | null>(null);
  const count = images.length;

  // Once the dialog has closed, focus goes back to the image that opened it.
  useEffect(() => {
    if (viewing !== null) return;
    returnFocusTo.current?.focus();
    returnFocusTo.current = null;
  }, [viewing]);

  if (count === 0) return null;

  return (
    <>
      <div
        role="group"
        aria-label={plural(count, 'image')}
        data-count={count}
        className={classNames(
          'mt-2 grid gap-0.5 overflow-hidden rounded-2xl border border-line',
          GRID_CLASSES[count],
        )}
      >
        {images.map((image, index) => (
          <button
            key={image.url}
            type="button"
            aria-label={buttonLabel(image, index + 1)}
            onClick={(event) => {
              returnFocusTo.current = event.currentTarget;
              setViewing(index);
            }}
            className={cellClasses(count, index)}
          >
            <img
              src={image.url}
              alt={image.alt}
              width={image.width}
              height={image.height}
              loading="lazy"
              decoding="async"
              className={
                count === 1 ? 'h-auto max-h-[32rem] w-full object-cover' : 'size-full object-cover'
              }
            />
          </button>
        ))}
      </div>
      <ImageViewer images={images} index={viewing} onClose={() => setViewing(null)} />
    </>
  );
}
