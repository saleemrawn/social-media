import type { CreatePostRequest, PostDTO, UpdatePostRequest } from '@odin/shared';
import { isRecordNotFound, prisma } from '../../core/db.js';
import { AppError } from '../../core/errors.js';
import { postSelect, toPostDTO } from '../../core/postDto.js';
import { livePostWhere, postNotFound } from './posts.queries.js';

/** The thread root for a new reply. The parent must be live and visible, or it is a 404. */
async function replyRootFor(viewerId: string, parentId: string): Promise<string> {
  const parent = await prisma.post.findFirst({
    where: { id: parentId, ...livePostWhere(viewerId) },
    select: { id: true, rootId: true },
  });
  if (!parent) throw postNotFound();
  return parent.rootId ?? parent.id;
}

/** 404 unless the post is live and visible; 403 unless `viewerId` wrote it. */
async function assertOwnLivePost(viewerId: string, postId: string): Promise<void> {
  const post = await prisma.post.findFirst({
    where: { id: postId, ...livePostWhere(viewerId) },
    select: { authorId: true },
  });
  if (!post) throw postNotFound();
  if (post.authorId !== viewerId) {
    throw new AppError('FORBIDDEN', 'You can only change your own posts');
  }
}

/** The write guard that `assertOwnLivePost` checked, so a concurrent delete still wins. */
function ownLivePostWhere(viewerId: string, postId: string) {
  return { id: postId, authorId: viewerId, deletedAt: null };
}

export async function createPost(viewerId: string, input: CreatePostRequest): Promise<PostDTO> {
  const parentId = input.parentId ?? null;
  const rootId = parentId ? await replyRootFor(viewerId, parentId) : null;
  const row = await prisma.post.create({
    data: { authorId: viewerId, content: input.content, parentId, rootId },
    select: postSelect(viewerId),
  });
  return toPostDTO(row);
}

/** Replaces the content and sets `editedAt`; no history is kept (spec 5.2). */
export async function updatePost(
  viewerId: string,
  postId: string,
  input: UpdatePostRequest,
): Promise<PostDTO> {
  await assertOwnLivePost(viewerId, postId);
  try {
    const row = await prisma.post.update({
      where: ownLivePostWhere(viewerId, postId),
      data: { content: input.content, editedAt: new Date() },
      select: postSelect(viewerId),
    });
    return toPostDTO(row);
  } catch (error) {
    // A delete committed after the ownership check: the guard no longer matches.
    if (isRecordNotFound(error)) throw postNotFound();
    throw error;
  }
}

/** Soft delete: sets `deletedAt` and removes the post's likes (spec 5.2). */
export async function deletePost(viewerId: string, postId: string): Promise<void> {
  await assertOwnLivePost(viewerId, postId);
  await prisma.$transaction(async (tx) => {
    const { count } = await tx.post.updateMany({
      where: ownLivePostWhere(viewerId, postId),
      data: { deletedAt: new Date() },
    });
    if (count === 0) throw postNotFound();
    await tx.like.deleteMany({ where: { postId } });
  });
}
