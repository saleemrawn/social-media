import { ImagePlus } from 'lucide-react';
import { useRef } from 'react';
import type { ChangeEvent } from 'react';
import { IMAGE_MIME_TYPES } from '@odin/shared';
import { Button, Icon } from '@/shared/ui';

const ACCEPTED_IMAGES = IMAGE_MIME_TYPES.join(',');

export interface AddImagesButtonProps {
  isDisabled: boolean;
  /** The id of the image error on screen, if any. */
  describedBy: string | undefined;
  onAdd: (files: readonly File[]) => void;
}

/** "Add images" (spec section 11): opens the file picker, several images at once. */
export function AddImagesButton({ isDisabled, describedBy, onAdd }: AddImagesButtonProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  function handleFiles(event: ChangeEvent<HTMLInputElement>): void {
    const files = [...(event.target.files ?? [])];
    // Cleared, so picking the same file again (e.g. after removing it) still fires a change.
    event.target.value = '';
    onAdd(files);
  }

  return (
    <div>
      <Button
        variant="ghost"
        size="icon"
        aria-label="Add images"
        aria-describedby={describedBy}
        disabled={isDisabled}
        onClick={() => inputRef.current?.click()}
        className="text-accent"
      >
        <Icon icon={ImagePlus} />
      </Button>
      <input
        ref={inputRef}
        type="file"
        multiple
        accept={ACCEPTED_IMAGES}
        aria-label="Choose images"
        tabIndex={-1}
        className="hidden"
        disabled={isDisabled}
        onChange={handleFiles}
      />
    </div>
  );
}
