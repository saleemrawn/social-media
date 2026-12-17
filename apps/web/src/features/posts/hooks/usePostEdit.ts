import { useEffect, useRef, useState } from 'react';
import type { PostDTO } from '@odin/shared';
import { useCurrentUser } from '@/features/auth';

/** What an edit changes (spec 5.2). Everything else about the post stays. */
type PostEdit = Pick<PostDTO, 'content' | 'images' | 'editedAt'>;

/**
 * Editing one post in place: whether the viewer may change it, i.e. edit or delete it (only its
 * author, and never a deleted post), whether the editor is open, and the post with its saved
 * edit. Only the text, the images and `editedAt` are taken from the answer, since the card's reply count can
 * move meanwhile and its likes are held by the like button. When the editor closes, the focus
 * returns to the Edit button.
 */
export function usePostEdit(post: PostDTO) {
  const viewer = useCurrentUser();
  const [edit, setEdit] = useState<PostEdit | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const editButtonRef = useRef<HTMLButtonElement>(null);
  const shouldReturnFocusRef = useRef(false);

  // The Edit button is gone while the editor is open, so it can only take the focus afterwards.
  useEffect(() => {
    if (isEditing || !shouldReturnFocusRef.current) return;
    shouldReturnFocusRef.current = false;
    editButtonRef.current?.focus();
  }, [isEditing]);

  function startEditing(): void {
    setIsEditing(true);
  }

  function cancelEditing(): void {
    shouldReturnFocusRef.current = true;
    setIsEditing(false);
  }

  function applyEdit({ content, images, editedAt }: PostEdit): void {
    setEdit({ content, images, editedAt });
    cancelEditing();
  }

  return {
    post: edit === null ? post : { ...post, ...edit },
    canChange: !post.deleted && post.author.id === viewer.id,
    isEditing,
    editButtonRef,
    startEditing,
    cancelEditing,
    applyEdit,
  };
}
