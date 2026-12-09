import type { ThreadPost } from '@odin/shared';
import { toPostDTO, type PostRow } from '../../core/postDto.js';
import { canView } from '../../core/visibility.js';

/** Inside a thread, a post the viewer can't see becomes an "unavailable" placeholder (spec 5.1). */
export function toThreadPost(row: PostRow, viewerId: string): ThreadPost {
  if (canView(viewerId, row.author)) return toPostDTO(row);
  return { id: row.id, parentId: row.parentId, unavailable: true };
}
