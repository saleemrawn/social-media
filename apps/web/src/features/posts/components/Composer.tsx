import { useId, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { validatePostContent } from '@odin/shared';
import type { PostDTO } from '@odin/shared';
import { useCurrentUser } from '@/features/auth';
import { fieldErrors } from '@/shared/api';
import { Avatar, Button, CARD, notify } from '@/shared/ui';
import { classNames } from '@/shared/utils/classNames';
import { createPost } from '../api';
import { useComposerImages } from '../hooks/useComposerImages';
import { imageChanges } from '../imageChanges';
import { imageErrorOf } from '../imageErrors';
import { AddImagesButton } from './AddImagesButton';
import { CharacterCounter } from './CharacterCounter';
import { ComposerImages } from './ComposerImages';
import { TEXT_AREA_CLASSES } from './textAreaClasses';

export interface ComposerProps {
  /** Called with the published post, e.g. to show it at the top of the feed. */
  onPosted: (post: PostDTO) => void;
  /** Makes this a reply box for that post: the reply's `parentId` and the author to address. */
  replyTo?: { id: string; username: string };
}

interface ComposerCopy {
  form: string;
  label: string;
  placeholder: string;
  submit: string;
  published: string;
  unverifiedHint: string;
}

const POST_COPY: ComposerCopy = {
  form: 'New post',
  label: "What's happening?",
  placeholder: "What's happening?",
  submit: 'Post',
  published: 'Post published',
  unverifiedHint: 'Verify your email to post — see the banner above.',
};

function replyCopy(username: string): ComposerCopy {
  return {
    form: 'Reply',
    label: `Reply to @${username}`,
    placeholder: 'Post your reply',
    submit: 'Reply',
    published: 'Reply posted',
    unverifiedHint: 'Verify your email to reply — see the banner above.',
  };
}

/**
 * Writes a new top-level post, or with `replyTo` a reply (spec section 11). The counter measures
 * the trimmed text in code points, as the API does, and the submit button stays disabled until
 * the text is valid. Up to 4 images can be attached, each with alt text; with one, the text may
 * be empty. An unverified user sees it disabled, with a pointer to the verification banner
 * (spec 5.10).
 */
export function Composer({ onPosted, replyTo }: ComposerProps) {
  const copy = replyTo === undefined ? POST_COPY : replyCopy(replyTo.username);
  const { emailVerified, avatarUrl, displayName } = useCurrentUser();
  const [content, setContent] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const images = useComposerImages();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const id = useId();
  const ids = {
    field: `${id}-content`,
    hint: `${id}-hint`,
    error: `${id}-error`,
    counter: `${id}-counter`,
    imagesError: `${id}-images-error`,
  };

  const hasImages = images.images.length > 0;
  const canPost =
    emailVerified && !isSubmitting && validatePostContent(content, { hasImages }) === null;
  const canAddImages = emailVerified && !isSubmitting && !images.isFull;
  const describedBy = [!emailVerified && ids.hint, error !== null && ids.error, ids.counter].filter(
    Boolean,
  );

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!canPost) return;
    setIsSubmitting(true);
    setError(null);
    try {
      const post = await createPost(
        replyTo === undefined ? { content } : { content, parentId: replyTo.id },
        imageChanges([], images.images).added,
      );
      setContent('');
      images.clear();
      // The Post button that had focus is now disabled; keep the keyboard in the composer.
      textareaRef.current?.focus();
      notify.success(copy.published);
      onPosted(post);
    } catch (failure) {
      showFailure(failure);
    } finally {
      setIsSubmitting(false);
    }
  }

  /** A field error shows inline (the text's, or the images'); anything else is a toast. */
  function showFailure(failure: unknown): void {
    const errors = fieldErrors(failure);
    const imageError = imageErrorOf(errors);
    if (errors.content !== undefined) {
      setError(errors.content);
      textareaRef.current?.focus();
    } else if (imageError !== undefined) {
      images.showError(imageError);
    } else {
      notify.fromApiError(failure);
    }
  }

  function handleRemove(key: string): void {
    images.remove(key);
    // Its buttons are gone; keep the keyboard in the composer.
    textareaRef.current?.focus();
  }

  return (
    <form
      aria-label={copy.form}
      noValidate
      onSubmit={(event) => void handleSubmit(event)}
      className={classNames(CARD, 'mb-2.5 flex gap-3 px-4 py-3')}
    >
      <Avatar src={avatarUrl} name={displayName} className="hidden sm:inline-flex" />
      <div className="min-w-0 flex-1">
        <label htmlFor={ids.field} className="sr-only">
          {copy.label}
        </label>
        <textarea
          ref={textareaRef}
          id={ids.field}
          name="content"
          rows={3}
          placeholder={copy.placeholder}
          value={content}
          disabled={!emailVerified}
          // Read-only, not disabled, while sending: focus stays put and nothing typed is lost.
          readOnly={isSubmitting}
          aria-invalid={error === null ? undefined : true}
          aria-describedby={describedBy.join(' ')}
          onChange={(event) => {
            setContent(event.target.value);
            setError(null);
          }}
          className={classNames(TEXT_AREA_CLASSES, 'min-h-20 text-lg')}
        />
        {!emailVerified && (
          <p id={ids.hint} className="mt-1 text-sm text-ink-muted">
            {copy.unverifiedHint}
          </p>
        )}
        {error !== null && (
          <p id={ids.error} className="mt-1 text-sm text-danger">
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
        <div className="mt-2 flex items-center justify-between gap-3">
          <AddImagesButton
            isDisabled={!canAddImages}
            describedBy={images.error === null ? undefined : ids.imagesError}
            onAdd={images.add}
          />
          <div className="flex items-center gap-3">
            <CharacterCounter id={ids.counter} content={content} />
            <Button type="submit" disabled={!canPost} isLoading={isSubmitting}>
              {copy.submit}
            </Button>
          </div>
        </div>
      </div>
    </form>
  );
}
