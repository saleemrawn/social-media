import type { PostDTO } from '@odin/shared';

export interface DeleteCopy {
  /** Names the Delete button, and with a question mark the dialog it opens. */
  action: string;
  deleted: string;
}

const POST_COPY: DeleteCopy = { action: 'Delete post', deleted: 'Post deleted' };
const REPLY_COPY: DeleteCopy = { action: 'Delete reply', deleted: 'Reply deleted' };

/** The words for deleting a post, or a reply when it answers another. */
export function deleteCopy({ parentId }: Pick<PostDTO, 'parentId'>): DeleteCopy {
  return parentId === null ? POST_COPY : REPLY_COPY;
}
