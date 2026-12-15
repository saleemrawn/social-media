import { AVATAR_FIELD } from '@odin/shared';
import { AppError } from '../../core/errors.js';
import { processImage, type ImageProcessing } from '../../core/uploads/index.js';

/** Avatar processing (spec section 9); storage is `core/storage`. */

const AVATAR_SIZE_PX = 400;

/** 400 VALIDATION_ERROR on the `avatar` field, the shape `validate` uses for other fields. */
export function invalidAvatar(message: string): AppError {
  return new AppError('VALIDATION_ERROR', 'Invalid request', [{ field: AVATAR_FIELD, message }]);
}

const AVATAR_PROCESSING = Object.freeze<ImageProcessing>({
  resize: (image) => image.resize(AVATAR_SIZE_PX, AVATAR_SIZE_PX, { fit: 'cover' }),
  invalidType: () => invalidAvatar('Avatar must be a JPEG, PNG or WebP image'),
  unreadable: () => invalidAvatar('Avatar image could not be read'),
});

/** Centre-crops an upload to a square WebP, after checking its type by its bytes. */
export async function processAvatar(upload: Buffer): Promise<Buffer> {
  return (await processImage(upload, AVATAR_PROCESSING)).data;
}
