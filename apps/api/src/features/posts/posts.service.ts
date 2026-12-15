import type { CreatePostRequest, PostDTO, UpdatePostRequest } from '@odin/shared';
import { isRecordNotFound, prisma } from '../../core/db.js';
import { AppError } from '../../core/errors.js';
import { postSelect, toPostDTO } from '../../core/postDto.js';
import {
  createNotification,
  publishNotifications,
  removeNotifications,
} from '../notifications/index.js';
import { livePostWhere } from '../../core/visibility.js';
import { deletePostImages, storePostImages, type ImageUpload } from './posts.images.js';
import { postNotFound } from './posts.queries.js';
import { publishNewPost } from './posts.realtime.js';

interface ReplyTarget {
  parentId: string;
  rootId: string;
  parentAuthorId: string;
}

/** Where a new reply goes. The parent must be live and visible, or it is a 404. */
async function replyTargetFor(viewerId: string, parentId: string): Promise<ReplyTarget> {
  const parent = await prisma.post.findFirst({
    where: { id: parentId, ...livePostWhere(viewerId) },
    select: { id: true, rootId: true, authorId: true },
  });
  if (!parent) throw postNotFound();
  return {
    parentId: parent.id,
    rootId: parent.rootId ?? parent.id,
    parentAuthorId: parent.authorId,
  };
}

/**
 * 404 unless the post is live and visible; 403 unless `viewerId` wrote it. Returns how many images
 * it has, which never changes after it is created.
 */
async function assertOwnLivePost(viewerId: string, postId: string): Promise<number> {
  const post = await prisma.post.findFirst({
    where: { id: postId, ...livePostWhere(viewerId) },
    select: { authorId: true, _count: { select: { images: true } } },
  });
  if (!post) throw postNotFound();
  if (post.authorId !== viewerId) {
    throw new AppError('FORBIDDEN', 'You can only change your own posts');
  }
  return post._count.images;
}

function emptyPost(): AppError {
  return new AppError('VALIDATION_ERROR', 'Invalid request', [
    { field: 'content', message: 'Post cannot be empty' },
  ]);
}

/** The write guard that `assertOwnLivePost` checked, so a concurrent delete still wins. */
function ownLivePostWhere(viewerId: string, postId: string) {
  return { id: postId, authorId: viewerId, deletedAt: null };
}

/**
 * Saves the post with its images, which are stored first (spec section 9). If the save fails, the
 * stored images are deleted again.
 */
async function savePost(
  viewerId: string,
  input: CreatePostRequest,
  target: ReplyTarget | null,
  uploads: readonly ImageUpload[],
) {
  const images = await storePostImages(viewerId, uploads);
  try {
    return await prisma.$transaction(async (tx) => {
      const created = await tx.post.create({
        data: {
          authorId: viewerId,
          content: input.content,
          parentId: target?.parentId ?? null,
          rootId: target?.rootId ?? null,
          images: { create: images },
        },
        select: postSelect(viewerId),
      });
      const reply = target
        ? await createNotification(tx, {
            type: 'REPLY',
            actorId: viewerId,
            recipientId: target.parentAuthorId,
            postId: created.id,
          })
        : null;
      return { post: created, notification: reply };
    });
  } catch (error) {
    await deletePostImages(images);
    throw error;
  }
}

/**
 * A reply notifies the parent's author (spec 5.7), in the same transaction as the post. A
 * top-level post is pushed to the author's followers' feeds once it commits (spec section 8).
 */
export async function createPost(
  viewerId: string,
  input: CreatePostRequest,
  images: readonly ImageUpload[] = [],
): Promise<PostDTO> {
  const target = input.parentId ? await replyTargetFor(viewerId, input.parentId) : null;
  const { post, notification } = await savePost(viewerId, input, target, images);
  await publishNotifications([notification]);
  if (!target) await publishNewPost({ id: post.id, authorId: viewerId });
  return toPostDTO(post);
}

/**
 * Replaces the content and sets `editedAt`; no history is kept, and the images stay (spec 5.2).
 * The text may be emptied only on a post with images.
 */
export async function updatePost(
  viewerId: string,
  postId: string,
  input: UpdatePostRequest,
): Promise<PostDTO> {
  const imageCount = await assertOwnLivePost(viewerId, postId);
  if (input.content === '' && imageCount === 0) throw emptyPost();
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

/**
 * Soft delete: sets `deletedAt`, removes the post's likes, its images and its REPLY notification
 * (5.2, 5.7). The image objects are deleted once that has committed.
 */
export async function deletePost(viewerId: string, postId: string): Promise<void> {
  await assertOwnLivePost(viewerId, postId);
  const images = await prisma.$transaction(async (tx) => {
    const { count } = await tx.post.updateMany({
      where: ownLivePostWhere(viewerId, postId),
      data: { deletedAt: new Date() },
    });
    if (count === 0) throw postNotFound();
    await tx.like.deleteMany({ where: { postId } });
    await removeNotifications(tx, { types: ['REPLY'], actorId: viewerId, postId });
    const removed = await tx.postImage.findMany({ where: { postId }, select: { key: true } });
    await tx.postImage.deleteMany({ where: { postId } });
    return removed;
  });
  await deletePostImages(images);
}
