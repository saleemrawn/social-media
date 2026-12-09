import { AVATAR_MAX_BYTES } from '@odin/shared';
import type { RequestHandler } from 'express';
import multer from 'multer';
import { AVATAR_FIELD, invalidAvatar } from './avatar.js';

const BYTES_PER_MB = 1024 * 1024;
/** Enough for a browser's or curl's part headers (Content-Disposition, Content-Type). */
const MAX_HEADER_PAIRS = 20;

/**
 * The body may hold the one file and nothing else, so memory use is bounded by `fileSize`.
 * multer's defaults would allow unlimited text fields of up to 1 MB each.
 */
const parseAvatar = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: AVATAR_MAX_BYTES,
    files: 1,
    fields: 0,
    parts: 1,
    headerPairs: MAX_HEADER_PAIRS,
  },
}).single(AVATAR_FIELD);

const MESSAGES: Partial<Record<multer.ErrorCode, string>> = Object.freeze({
  LIMIT_FILE_SIZE: `Avatar must be at most ${AVATAR_MAX_BYTES / BYTES_PER_MB} MB`,
  LIMIT_FILE_COUNT: 'Upload a single image',
  LIMIT_FIELD_COUNT: 'Send only the image',
  LIMIT_PART_COUNT: 'Send only the image',
  LIMIT_UNEXPECTED_FILE: `Upload the image in the "${AVATAR_FIELD}" field`,
});

/**
 * Parses `multipart/form-data` with one `avatar` file into memory (spec section 9). Every upload
 * problem, including a malformed multipart body, is the client's: 400 VALIDATION_ERROR.
 */
export const avatarUpload: RequestHandler = (req, res, next) => {
  parseAvatar(req, res, (error: unknown) => {
    if (!error) {
      next();
      return;
    }
    if (error instanceof multer.MulterError) {
      next(invalidAvatar(MESSAGES[error.code] ?? error.message));
      return;
    }
    next(invalidAvatar('The upload could not be read'));
  });
};
