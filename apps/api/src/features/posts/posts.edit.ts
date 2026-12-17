import { POST_MAX_IMAGES, type PostDTO, type UpdatePostRequest } from '@odin/shared';
import { prisma, type Db } from '../../core/db.js';
import { AppError } from '../../core/errors.js';
import { postSelect, toPostDTO, type PostRow } from '../../core/postDto.js';
import {
  deletePostImages,
  invalidImages,
  storePostImages,
  TOO_MANY_IMAGES,
  type ImageUpload,
  type StoredImage,
} from './posts.images.js';
import { assertOwnLivePost, ownLivePostWhere, postNotFound } from './posts.queries.js';

/** Editing a post: its text, and which images it has (spec 5.2, section 9). */

const IMAGES_CHANGED = "This post's images have changed. Reload and try again.";

/** An image already on the post. */
interface CurrentImage {
  readonly id: string;
  readonly key: string;
  readonly alt: string;
  readonly position: number;
}

/** What an edit does to the images already on the post. */
interface ImagePlan {
  readonly removed: readonly CurrentImage[];
  /** The images that stay, as they should end up: the new alt text, and no gaps in `position`. */
  readonly kept: readonly CurrentImage[];
  /** Those of `kept` that differ from their rows, lowest position first. */
  readonly changed: readonly CurrentImage[];
}

function emptyPost(): AppError {
  return new AppError('VALIDATION_ERROR', 'Invalid request', [
    { field: 'content', message: 'Post cannot be empty' },
  ]);
}

function currentImages(db: Db, postId: string): Promise<CurrentImage[]> {
  return db.postImage.findMany({
    where: { postId },
    select: { id: true, key: true, alt: true, position: true },
    orderBy: { position: 'asc' },
  });
}

/**
 * Works out the edit against the images the post has now, or throws its 400: an image that isn't
 * on the post, more than 4 in the result, or a post left with neither text nor images. An image
 * that is both removed and described is removed.
 */
function planImages(
  current: readonly CurrentImage[],
  { content, removeImages = [], describeImages = [] }: UpdatePostRequest,
  addedCount: number,
): ImagePlan {
  const currentIds = new Set(current.map(({ id }) => id));
  const namedIds = [...removeImages, ...describeImages.map(({ id }) => id)];
  if (namedIds.some((id) => !currentIds.has(id))) throw invalidImages(IMAGES_CHANGED);

  const removedIds = new Set(removeImages);
  const newAlts = new Map(describeImages.map(({ id, alt }) => [id, alt]));
  const staying = current.filter(({ id }) => !removedIds.has(id));
  const kept = staying.map((image, position) => ({
    ...image,
    alt: newAlts.get(image.id) ?? image.alt,
    position,
  }));

  const total = kept.length + addedCount;
  if (total > POST_MAX_IMAGES) throw invalidImages(TOO_MANY_IMAGES);
  if (total === 0 && content === '') throw emptyPost();

  return {
    removed: current.filter(({ id }) => removedIds.has(id)),
    kept,
    changed: kept.filter(
      (image, index) =>
        image.alt !== staying[index]?.alt || image.position !== staying[index].position,
    ),
  };
}

async function applyImagePlan(
  tx: Db,
  postId: string,
  { removed, kept, changed }: ImagePlan,
  added: readonly StoredImage[],
): Promise<void> {
  if (removed.length > 0) {
    await tx.postImage.deleteMany({ where: { id: { in: removed.map(({ id }) => id) } } });
  }
  // One at a time, in order: each moves down into a place already free, so the unique
  // (postId, position) holds after every statement.
  for (const { id, alt, position } of changed) {
    await tx.postImage.update({ where: { id }, data: { alt, position } });
  }
  if (added.length > 0) {
    await tx.postImage.createMany({
      data: added.map((image, index) => ({ ...image, postId, position: kept.length + index })),
    });
  }
}

/**
 * Saves the edit. Updating the post first locks its row, so a concurrent edit or delete waits and
 * the images read next can't change: the plan is made again from them.
 */
function saveEdit(
  viewerId: string,
  postId: string,
  input: UpdatePostRequest,
  added: readonly StoredImage[],
): Promise<{ row: PostRow; removed: readonly CurrentImage[] }> {
  return prisma.$transaction(async (tx) => {
    const { count } = await tx.post.updateMany({
      where: ownLivePostWhere(viewerId, postId),
      data: { content: input.content, editedAt: new Date() },
    });
    // A delete committed after the ownership check: the guard no longer matches.
    if (count === 0) throw postNotFound();
    const plan = planImages(await currentImages(tx, postId), input, added.length);
    await applyImagePlan(tx, postId, plan, added);
    const row = await tx.post.findUniqueOrThrow({
      where: { id: postId },
      select: postSelect(viewerId),
    });
    return { row, removed: plan.removed };
  });
}

/**
 * Replaces the content, removes, describes and adds images, and sets `editedAt`, all or nothing;
 * no history is kept (spec 5.2). Images the edit doesn't name stay, and new ones go at the end.
 * New images are stored before the save and deleted again if it fails; the objects of removed ones
 * are deleted once it has committed.
 */
export async function updatePost(
  viewerId: string,
  postId: string,
  input: UpdatePostRequest,
  uploads: readonly ImageUpload[] = [],
): Promise<PostDTO> {
  await assertOwnLivePost(viewerId, postId);
  // Checked before any upload is processed, then again under the lock.
  const { kept } = planImages(await currentImages(prisma, postId), input, uploads.length);
  const added = await storePostImages(viewerId, uploads, kept.length);
  const { row, removed } = await saveEdit(viewerId, postId, input, added).catch(
    async (error: unknown) => {
      await deletePostImages(added);
      throw error;
    },
  );
  await deletePostImages(removed);
  return toPostDTO(row);
}
