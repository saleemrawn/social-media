import { useId, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { codePointLength, POST_MAX_LENGTH, validatePostContent } from '@odin/shared';
import type { PostDTO } from '@odin/shared';
import { useCurrentUser } from '@/features/auth';
import { fieldErrors } from '@/shared/api';
import { Avatar, Button, notify } from '@/shared/ui';
import { classNames } from '@/shared/utils/classNames';
import { createPost } from '../api';

/** The counter turns amber when this few characters are left. */
const COUNTER_WARNING_AT = 20;

const TEXTAREA_CLASSES =
  'block w-full resize-none bg-transparent text-lg field-sizing-content min-h-20 ' +
  'rounded-md placeholder:text-zinc-500 disabled:cursor-not-allowed ' +
  'focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-sky-600';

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

function counterClasses(remaining: number): string {
  if (remaining < 0) return 'font-semibold text-red-700 dark:text-red-400';
  if (remaining <= COUNTER_WARNING_AT) return 'text-amber-700 dark:text-amber-400';
  return 'text-zinc-600 dark:text-zinc-400';
}

/**
 * Writes a new top-level post, or with `replyTo` a reply (spec section 11). The counter measures
 * the trimmed text in code points, as the API does, and the submit button stays disabled until
 * the text is valid. An unverified user sees it disabled, with a pointer to the verification
 * banner (spec 5.10).
 */
export function Composer({ onPosted, replyTo }: ComposerProps) {
  const copy = replyTo === undefined ? POST_COPY : replyCopy(replyTo.username);
  const { emailVerified, avatarUrl, displayName } = useCurrentUser();
  const [content, setContent] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const id = useId();
  const ids = {
    field: `${id}-content`,
    hint: `${id}-hint`,
    error: `${id}-error`,
    counter: `${id}-counter`,
  };

  const remaining = POST_MAX_LENGTH - codePointLength(content.trim());
  const canPost = emailVerified && !isSubmitting && validatePostContent(content) === null;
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
      );
      setContent('');
      // The Post button that had focus is now disabled; keep the keyboard in the composer.
      textareaRef.current?.focus();
      notify.success(copy.published);
      onPosted(post);
    } catch (failure) {
      const message = fieldErrors(failure).content;
      if (message === undefined) {
        notify.fromApiError(failure);
      } else {
        setError(message);
        textareaRef.current?.focus();
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <form
      aria-label={copy.form}
      noValidate
      onSubmit={(event) => void handleSubmit(event)}
      className="flex gap-3 border-b border-zinc-200 px-4 py-3 dark:border-zinc-800"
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
          <p id={ids.hint} className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
            {copy.unverifiedHint}
          </p>
        )}
        {error !== null && (
          <p id={ids.error} className="mt-1 text-sm text-red-700 dark:text-red-400">
            {error}
          </p>
        )}
        <div className="mt-2 flex items-center justify-end gap-3">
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
    </form>
  );
}
