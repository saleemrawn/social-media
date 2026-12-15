import { randomBytes } from 'node:crypto';

/** The folders objects are stored in (spec section 9). The local driver serves each one. */
export const STORAGE_FOLDERS = Object.freeze(['avatars', 'posts'] as const);
export type StorageFolder = (typeof STORAGE_FOLDERS)[number];

/** Every stored image is a WebP (spec section 9). */
export const WEBP_CONTENT_TYPE = 'image/webp';
/** 64 random bits: a key is never reused and can't be guessed. */
const KEY_SUFFIX_BYTES = 8;

/** A fresh key for an image owned by `ownerId`: `{folder}/{ownerId}-{random}.webp`. */
export function newObjectKey(folder: StorageFolder, ownerId: string): string {
  return `${folder}/${ownerId}-${randomBytes(KEY_SUFFIX_BYTES).toString('hex')}.webp`;
}
