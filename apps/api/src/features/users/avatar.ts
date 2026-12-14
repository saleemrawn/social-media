import { randomBytes } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { AVATAR_FIELD } from '@odin/shared';
import sharp from 'sharp';
import { config } from '../../core/config.js';
import { AppError } from '../../core/errors.js';

/** Avatar processing and storage (spec section 9). */

const AVATAR_SIZE_PX = 400;
/** Stored paths are relative to UPLOAD_DIR, so `avatars/…` is served as `/uploads/avatars/…`. */
export const AVATAR_DIR = 'avatars';
const ACCEPTED_FORMATS: ReadonlySet<string> = new Set(['jpeg', 'png', 'webp']);
/** Guards against decompression bombs: a small file can still declare a huge canvas. */
const MAX_INPUT_PIXELS = 50_000_000;
const FILE_SUFFIX_BYTES = 8;

export const avatarsDir = (): string => join(config.uploadDir, AVATAR_DIR);

/** 400 VALIDATION_ERROR on the `avatar` field, the shape `validate` uses for other fields. */
export function invalidAvatar(message: string): AppError {
  return new AppError('VALIDATION_ERROR', 'Invalid request', [{ field: AVATAR_FIELD, message }]);
}

async function detectFormat(upload: Buffer): Promise<string | undefined> {
  try {
    return (await sharp(upload).metadata()).format;
  } catch {
    return undefined;
  }
}

/**
 * Checks the type by its magic bytes (never the filename or the client's MIME type), then
 * centre-crops to a square WebP. sharp drops all metadata (EXIF, GPS…) unless asked to keep it.
 */
export async function processAvatar(upload: Buffer): Promise<Buffer> {
  const format = await detectFormat(upload);
  if (!format || !ACCEPTED_FORMATS.has(format)) {
    throw invalidAvatar('Avatar must be a JPEG, PNG or WebP image');
  }
  try {
    return await sharp(upload, { limitInputPixels: MAX_INPUT_PIXELS })
      .autoOrient()
      .resize(AVATAR_SIZE_PX, AVATAR_SIZE_PX, { fit: 'cover' })
      .webp()
      .toBuffer();
  } catch {
    // A truncated or corrupt file, or one over the pixel limit: the client's file is at fault.
    throw invalidAvatar('Avatar image could not be read');
  }
}

/** Writes a processed avatar under a new random name and returns its stored path. */
export async function saveAvatar(userId: string, image: Buffer): Promise<string> {
  const fileName = `${userId}-${randomBytes(FILE_SUFFIX_BYTES).toString('hex')}.webp`;
  await mkdir(avatarsDir(), { recursive: true });
  await writeFile(join(avatarsDir(), fileName), image, { flag: 'wx' });
  return `${AVATAR_DIR}/${fileName}`;
}

/** The file a stored path names, but only when it sits directly inside the avatars folder. */
function avatarFileFor(avatarPath: string): string | null {
  const file = resolve(config.uploadDir, avatarPath);
  const inside = relative(avatarsDir(), file);
  if (!inside || inside.startsWith('..') || isAbsolute(inside) || inside.includes(sep)) {
    return null;
  }
  return file;
}

/**
 * Deletes a replaced or removed avatar. This runs after the database change has committed, so a
 * failure is logged rather than failing the request; a missing file is already the goal.
 */
export async function removeAvatarFile(avatarPath: string): Promise<void> {
  const file = avatarFileFor(avatarPath);
  if (!file) {
    console.warn(`Not deleting avatar outside ${avatarsDir()}: ${avatarPath}`);
    return;
  }
  try {
    await unlink(file);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return;
    console.error(`Failed to delete avatar file ${file}`, error);
  }
}
