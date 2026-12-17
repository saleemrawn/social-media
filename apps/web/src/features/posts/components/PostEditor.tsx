import { useEffect, useId, useRef } from 'react';
import { validatePostContent } from '@odin/shared';
import type { PostDTO } from '@odin/shared';
import { fieldErrors } from '@/shared/api';
import { useForm } from '@/shared/hooks/useForm';
import { Button, notify } from '@/shared/ui';
import { classNames } from '@/shared/utils/classNames';
import { updatePost } from '../api';
import { editCopy } from '../editCopy';
import { useComposerImages } from '../hooks/useComposerImages';
import { imageChanges } from '../imageChanges';
import { imageErrorOf } from '../imageErrors';
import { AddImagesButton } from './AddImagesButton';
import { CharacterCounter } from './CharacterCounter';
import { ComposerImages } from './ComposerImages';
import { TEXT_AREA_CLASSES } from './textAreaClasses';

export interface PostEditorProps {
  post: PostDTO;
  /** Called with the post as the server saved it. */
  onSaved: (post: PostDTO) => void;
  onCancel: () => void;
}

/**
 * Edits the viewer's own post or reply, in the card (spec section 11): its text, and its images,
 * which can be removed, described and added to. Everything is staged until Save, which sends it
 * in one request. Save stays disabled until the text is valid (it may be empty while an image
 * stays) and something differs from the post, so a post is never marked edited for nothing. A
 * failed save keeps the draft: an error about the text or the images shows inline, any other as
 * a toast.
 */
export function PostEditor({ post, onSaved, onCancel }: PostEditorProps) {
  const copy = editCopy(post);
  const id = useId();
  const ids = {
    field: `${id}-content`,
    error: `${id}-error`,
    counter: `${id}-counter`,
    imagesError: `${id}-images-error`,
  };
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const images = useComposerImages(post.images);
  const changes = imageChanges(post.images, images.images);

  // The text box takes the focus as the editor opens, ready to add to the end.
  useEffect(() => {
    const element = textareaRef.current;
    element?.focus();
    element?.setSelectionRange(element.value.length, element.value.length);
  }, []);

  function contentError(content: string): string | null {
    return validatePostContent(content, { hasImages: images.images.length > 0 });
  }

  const { fieldProps, handleSubmit, isSubmitting } = useForm({
    initialValues: { content: post.content },
    validate: ({ content }) => {
      const error = contentError(content);
      return error === null ? {} : { content: error };
    },
    onSubmit: async ({ content }) => {
      try {
        const saved = await updatePost(post.id, { content, ...changes.fields }, changes.added);
        notify.success(copy.updated);
        onSaved(saved);
      } catch (failure) {
        // An error about the images shows with them; useForm handles the rest.
        const imageError = imageErrorOf(fieldErrors(failure));
        if (imageError === undefined) throw failure;
        images.showError(imageError);
      }
    },
  });
  const { error, value, ...field } = fieldProps('content');
  const canSave =
    !isSubmitting &&
    contentError(value) === null &&
    (value.trim() !== post.content.trim() || changes.hasChanges);

  function handleRemove(key: string): void {
    images.remove(key);
    // Its buttons are gone; keep the keyboard in the editor.
    textareaRef.current?.focus();
  }

  return (
    <form
      aria-label={copy.action}
      noValidate
      onSubmit={(event) => void handleSubmit(event)}
      className="pt-1"
    >
      <label htmlFor={ids.field} className="sr-only">
        {copy.label}
      </label>
      <textarea
        {...field}
        ref={textareaRef}
        id={ids.field}
        rows={2}
        value={value}
        // Read-only, not disabled, while sending: focus stays put and nothing typed is lost.
        readOnly={isSubmitting}
        aria-invalid={error === undefined ? undefined : true}
        aria-describedby={classNames(error !== undefined && ids.error, ids.counter)}
        className={TEXT_AREA_CLASSES}
      />
      {error !== undefined && (
        <p id={ids.error} className="mt-2 text-sm text-danger">
          {error}
        </p>
      )}
      <ComposerImages
        images={images.images}
        error={images.error}
        errorId={ids.imagesError}
        isDisabled={isSubmitting}
        onRemove={handleRemove}
        onDescribe={images.setAlt}
      />
      <div className="mt-3 flex items-center gap-2">
        <AddImagesButton
          isDisabled={isSubmitting || images.isFull}
          describedBy={images.error === null ? undefined : ids.imagesError}
          onAdd={images.add}
        />
        <div className="ml-auto">
          <CharacterCounter id={ids.counter} content={value} />
        </div>
        <Button variant="ghost" size="sm" disabled={isSubmitting} onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" size="sm" disabled={!canSave} isLoading={isSubmitting}>
          Save
        </Button>
      </div>
    </form>
  );
}
