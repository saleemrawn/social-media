/**
 * A real 1×1 PNG: the API checks an upload's bytes and processes it with sharp, so a stand-in
 * wouldn't do (spec section 9). Used for avatars and post images.
 */
export const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);
