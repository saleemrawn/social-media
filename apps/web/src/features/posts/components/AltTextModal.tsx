import { useState } from 'react';
import { codePointLength, POST_IMAGE_ALT_MAX_LENGTH, validateImageAlt } from '@odin/shared';
import { Button, Modal, TextAreaField } from '@/shared/ui';
import type { ComposerImage } from '../hooks/useComposerImages';

const DESCRIPTION_ROWS = 4;

interface AltTextFormProps {
  image: ComposerImage;
  onSave: (alt: string) => void;
  onCancel: () => void;
}

/**
 * The description being edited. It lives only while the dialog is open, so each opening starts
 * from the saved text. The buttons don't submit: the dialog sits inside the composer's form.
 */
function AltTextForm({ image, onSave, onCancel }: AltTextFormProps) {
  const [draft, setDraft] = useState(image.alt);
  const error = validateImageAlt(draft);
  const remaining = POST_IMAGE_ALT_MAX_LENGTH - codePointLength(draft.trim());

  return (
    <div className="flex flex-col gap-4">
      <img
        src={image.previewUrl}
        alt=""
        className="max-h-60 w-full rounded-xl bg-canvas object-contain"
      />
      <p className="text-sm text-ink-muted">
        Describe the image for people who can’t see it. Screen readers read this out.
      </p>
      <TextAreaField
        label="Description"
        rows={DESCRIPTION_ROWS}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        error={error ?? undefined}
        hint={`${remaining} characters left`}
      />
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button disabled={error !== null} onClick={() => onSave(draft.trim())}>
          Save
        </Button>
      </div>
    </div>
  );
}

export interface AltTextModalProps {
  /** The image being described; null keeps the dialog closed. */
  image: ComposerImage | null;
  /** Its place in the post, counted from 1. */
  number: number;
  onSave: (alt: string) => void;
  onClose: () => void;
}

/** Edits an attached image's alt text (spec section 11), up to 1000 characters. */
export function AltTextModal({ image, number, onSave, onClose }: AltTextModalProps) {
  return (
    <Modal isOpen={image !== null} onClose={onClose} title={`Describe image ${number}`}>
      {image !== null && (
        <AltTextForm key={image.key} image={image} onSave={onSave} onCancel={onClose} />
      )}
    </Modal>
  );
}
