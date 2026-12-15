import { ImagePlus } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import {
  codePointLength,
  IMAGE_MIME_TYPES,
  POST_IMAGE_ALT_FIELD,
  POST_IMAGES_FIELD,
  POST_MAX_LENGTH,
  validatePostContent,
} from '@odin/shared';
import type { PostDTO } from '@odin/shared';
import { useCurrentUser } from '@/features/auth';
import { fieldErrors } from '@/shared/api';
import { Avatar, Button, CARD, Icon, notify } from '@/shared/ui';
import { classNames } from '@/shared/utils/classNames';
import { createPost } from '../api';
import { useComposerImages } from '../hooks/useComposerImages';
import { ComposerImages } from './ComposerImages';

/** The counter turns amber when this few characters are left. */
const COUNTER_WARNING_AT = 20;
const ACCEPTED_IMAGES = IMAGE_MIME_TYPES.join(',');

const TEXTAREA_CLASSES =
  'block w-full resize-none bg-transparent text-lg field-sizing-content min-h-20 ' +
  'rounded-md placeholder:text-ink-muted disabled:cursor-not-allowed ' +
  'focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent';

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

function counterLabel(remaining: number): string {
  return remaining < 0 ? `${-remaining} characters over` : `${remaining} characters left`;
}

/** A server error about the images or their alt text (spec section 9), shown with the images. */
function imageErrorOf(errors: Readonly<Record<string, string>>): string | undefined {
  const altError = Object.entries(errors).find(([field]) => field.startsWith(POST_IMAGE_ALT_FIELD));
  return errors[POST_IMAGES_FIELD] ?? altError?.[1];
}

function counterClasses(remaining: number): string {
  if (remaining < 0) return 'font-semibold text-danger';
  if (remaining <= COUNTER_WARNING_AT) return 'text-warning';
  return 'text-ink-muted';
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
  const fileInputRef = useRef<HTMLInputElement>(null);
  const id = useId();
  const ids = {
    field: `${id}-content`,
    hint: `${id}-hint`,
    error: `${id}-error`,
    counter: `${id}-counter`,
    imagesError: `${id}-images-error`,
  };

  const remaining = POST_MAX_LENGTH - codePointLength(content.trim());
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
        images.images.map(({ file, alt }) => ({ file, alt })),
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

  function handleFiles(event: ChangeEvent<HTMLInputElement>): void {
    const files = [...(event.target.files ?? [])];
    // Cleared, so picking the same file again (e.g. after removing it) still fires a change.
    event.target.value = '';
    images.add(files);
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
          className={TEXTAREA_CLASSES}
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
          isDisabled={isSubmitting}
          onRemove={handleRemove}
          onDescribe={images.setAlt}
        />
        {images.error !== null && (
          <p id={ids.imagesError} role="alert" className="mt-2 text-sm text-danger">
            {images.error}
          </p>
        )}
        <div className="mt-2 flex items-center justify-between gap-3">
          <div>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Add images"
              aria-describedby={images.error === null ? undefined : ids.imagesError}
              disabled={!canAddImages}
              onClick={() => fileInputRef.current?.click()}
              className="text-accent"
            >
              <Icon icon={ImagePlus} />
            </Button>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept={ACCEPTED_IMAGES}
              aria-label="Choose images"
              tabIndex={-1}
              className="hidden"
              disabled={!canAddImages}
              onChange={handleFiles}
            />
          </div>
          <div className="flex items-center gap-3">
            <span className={classNames('text-sm tabular-nums', counterClasses(remaining))}>
              <span aria-hidden="true">{remaining}</span>
              <span id={ids.counter} className="sr-only">
                {counterLabel(remaining)}
              </span>
            </span>
            <Button type="submit" disabled={!canPost} isLoading={isSubmitting}>
              {copy.submit}
            </Button>
          </div>
        </div>
      </div>
    </form>
  );
}
