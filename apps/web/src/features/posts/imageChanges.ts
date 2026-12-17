import type { PostImageDTO, UpdatePostRequest } from '@odin/shared';
import type { PostImageInput } from './api';
import type { ComposerImage } from './hooks/useComposerImages';

export interface ImageChanges {
  /** The fields of `PATCH /posts/:id` for the saved images; left out when there is nothing to do. */
  fields: Pick<UpdatePostRequest, 'removeImages' | 'describeImages'>;
  /** New images, in order. */
  added: PostImageInput[];
  hasChanges: boolean;
}

/**
 * What an edit does to a post's images (spec section 9): `saved` are the ones on the post,
 * `staged` those in the editor, where a saved image is known by its id.
 */
export function imageChanges(
  saved: readonly PostImageDTO[],
  staged: readonly ComposerImage[],
): ImageChanges {
  const stagedByKey = new Map(staged.map((image) => [image.key, image]));
  const removeImages = saved.filter(({ id }) => !stagedByKey.has(id)).map(({ id }) => id);
  const describeImages = saved.flatMap(({ id, alt }) => {
    const image = stagedByKey.get(id);
    return image === undefined || image.alt === alt ? [] : [{ id, alt: image.alt }];
  });
  const added = staged.flatMap(({ file, alt }) => (file === null ? [] : [{ file, alt }]));

  return {
    fields: {
      ...(removeImages.length > 0 && { removeImages }),
      ...(describeImages.length > 0 && { describeImages }),
    },
    added,
    hasChanges: removeImages.length + describeImages.length + added.length > 0,
  };
}
