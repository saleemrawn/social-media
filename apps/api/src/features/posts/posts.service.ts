import type { CreatePostRequest, PostDTO } from '@odin/shared';
import { prisma } from '../../core/db.js';
import { postSelect, toPostDTO } from '../../core/postDto.js';
import {
  createNotification,
  publishNotifications,
  removeNotifications,
} from '../notifications/index.js';
import { livePostWhere } from '../../core/visibility.js';
import { deletePostImages, storePostImages, type ImageUpload } from './posts.images.js';
import { assertOwnLivePost, ownLivePostWhere, postNotFound } from './posts.queries.js';
import { publishNewPost, publishPostDeleted } from './posts.realtime.js';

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
 * Soft delete: sets `deletedAt`, removes the post's likes, its images and its REPLY notification
 * (5.2, 5.7). Once that has committed, the post's subscribers are told (spec section 8), then the
 * image objects are deleted.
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
  await publishPostDeleted(postId);
  await deletePostImages(images);
}
