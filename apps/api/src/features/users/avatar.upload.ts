import { AVATAR_FIELD, AVATAR_MAX_BYTES } from '@odin/shared';
import { multipartParser } from '../../core/uploads/index.js';
import { invalidAvatar } from './avatar.js';

const BYTES_PER_MB = 1024 * 1024;

/**
 * Parses `multipart/form-data` with one `avatar` file into memory (spec section 9). The body may
 * hold the one file and nothing else, so memory use is bounded by the file limit.
 */
export const avatarUpload = multipartParser({
  fileField: AVATAR_FIELD,
  maxFiles: 1,
  maxFileBytes: AVATAR_MAX_BYTES,
  maxFields: 0,
  messages: Object.freeze({
    LIMIT_FILE_SIZE: `Avatar must be at most ${AVATAR_MAX_BYTES / BYTES_PER_MB} MB`,
    LIMIT_FILE_COUNT: 'Upload a single image',
    LIMIT_FIELD_COUNT: 'Send only the image',
    LIMIT_PART_COUNT: 'Send only the image',
    LIMIT_UNEXPECTED_FILE: `Upload the image in the "${AVATAR_FIELD}" field`,
  }),
  invalid: invalidAvatar,
});
