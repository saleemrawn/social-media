import { useId } from 'react';
import { validatePostContent } from '@odin/shared';
import type { PostDTO } from '@odin/shared';
import { useForm } from '@/shared/hooks/useForm';
import { Button, notify } from '@/shared/ui';
import { classNames } from '@/shared/utils/classNames';
import { updatePost } from '../api';
import { editCopy } from '../editCopy';
import { CharacterCounter } from './CharacterCounter';
import { TEXT_AREA_CLASSES } from './textAreaClasses';

/** Focuses the text box as the editor opens, ready to add to the end. A stable ref callback. */
function focusAtEnd(element: HTMLTextAreaElement | null): void {
  element?.focus();
  element?.setSelectionRange(element.value.length, element.value.length);
}

export interface PostEditorProps {
  post: PostDTO;
  /** Called with the post as the server saved it. */
  onSaved: (post: PostDTO) => void;
  onCancel: () => void;
}

/**
 * Edits the text of the viewer's own post or reply, in the card (spec section 11). Save stays
 * disabled until the text is valid and differs from the post's once trimmed, so a post is never
 * marked edited for nothing. The images stay, and with them the text may be empty. A failed save
 * keeps the text: an error about it shows inline, any other as a toast.
 */
export function PostEditor({ post, onSaved, onCancel }: PostEditorProps) {
  const copy = editCopy(post);
  const id = useId();
  const ids = { field: `${id}-content`, error: `${id}-error`, counter: `${id}-counter` };

  function contentError(content: string): string | null {
    return validatePostContent(content, { hasImages: post.images.length > 0 });
  }

  const { fieldProps, handleSubmit, isSubmitting } = useForm({
    initialValues: { content: post.content },
    validate: ({ content }) => {
      const error = contentError(content);
      return error === null ? {} : { content: error };
    },
    onSubmit: async ({ content }) => {
      const saved = await updatePost(post.id, { content });
      notify.success(copy.updated);
      onSaved(saved);
    },
  });
  const { error, value, ...field } = fieldProps('content');
  const canSave =
    !isSubmitting && contentError(value) === null && value.trim() !== post.content.trim();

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
        ref={focusAtEnd}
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
      <div className="mt-3 flex items-center justify-end gap-2">
        <CharacterCounter id={ids.counter} content={value} />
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
