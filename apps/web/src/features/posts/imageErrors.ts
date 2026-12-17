import {
  POST_DESCRIBE_IMAGES_FIELD,
  POST_IMAGE_ALT_FIELD,
  POST_IMAGES_FIELD,
  POST_REMOVE_IMAGES_FIELD,
} from '@odin/shared';

/** The fields about a post's images; a server error may name an entry, e.g. `alt[0]`. */
const IMAGE_FIELDS = [
  POST_IMAGES_FIELD,
  POST_IMAGE_ALT_FIELD,
  POST_REMOVE_IMAGES_FIELD,
  POST_DESCRIBE_IMAGES_FIELD,
];

/** A server error about the images or their alt text (spec section 9), shown with the images. */
export function imageErrorOf(errors: Readonly<Record<string, string>>): string | undefined {
  return Object.entries(errors).find(([field]) =>
    IMAGE_FIELDS.some((name) => field === name || field.startsWith(`${name}[`)),
  )?.[1];
}
