import type { PostDTO } from '@odin/shared';

export interface EditCopy {
  /** Names the Edit button and the editor it opens. */
  action: string;
  label: string;
  updated: string;
}

const POST_COPY: EditCopy = {
  action: 'Edit post',
  label: 'Post text',
  updated: 'Post updated',
};

const REPLY_COPY: EditCopy = {
  action: 'Edit reply',
  label: 'Reply text',
  updated: 'Reply updated',
};

/** The words for editing a post, or a reply when it answers another. */
export function editCopy({ parentId }: Pick<PostDTO, 'parentId'>): EditCopy {
  return parentId === null ? POST_COPY : REPLY_COPY;
}
