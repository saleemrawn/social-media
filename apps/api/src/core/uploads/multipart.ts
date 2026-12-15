import type { RequestHandler } from 'express';
import multer from 'multer';
import type { AppError } from '../errors.js';

/** Enough for a browser's or curl's part headers (Content-Disposition, Content-Type). */
const MAX_HEADER_PAIRS = 20;
/** Text fields carry short values (a post, an alt text); multer's default allows 1 MB each. */
const MAX_FIELD_BYTES = 16 * 1024;

export interface MultipartOptions {
  /** The field the files come in. */
  readonly fileField: string;
  readonly maxFiles: number;
  readonly maxFileBytes: number;
  /** Text fields allowed beside the files; 0 means the files and nothing else. */
  readonly maxFields: number;
  /** Messages for multer's limit errors; any other limit falls back to multer's own text. */
  readonly messages: Partial<Record<multer.ErrorCode, string>>;
  /** Builds the 400 for an upload problem, on the field the client should look at. */
  readonly invalid: (message: string) => AppError;
}

/**
 * Parses `multipart/form-data` into memory: up to `maxFiles` files in `fileField` (as
 * `req.files`) and up to `maxFields` text fields (into `req.body`). Every limit is set, so memory
 * use is bounded by `maxFiles × maxFileBytes` plus 16 KB a text field; multer's defaults would allow
 * unlimited text fields of up to 1 MB each. A request that isn't multipart passes through untouched. Every upload
 * problem, a malformed body included, is the client's: the `invalid` 400.
 */
export function multipartParser(options: MultipartOptions): RequestHandler {
  const parse = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: options.maxFileBytes,
      files: options.maxFiles,
      fields: options.maxFields,
      fieldSize: MAX_FIELD_BYTES,
      parts: options.maxFiles + options.maxFields,
      headerPairs: MAX_HEADER_PAIRS,
    },
  }).array(options.fileField, options.maxFiles);

  return (req, res, next) => {
    parse(req, res, (error: unknown) => {
      if (!error) {
        next();
        return;
      }
      if (error instanceof multer.MulterError) {
        next(options.invalid(options.messages[error.code] ?? error.message));
        return;
      }
      next(options.invalid('The upload could not be read'));
    });
  };
}

/**
 * The files `multipartParser` read, in the order they were sent; none for a JSON request. It takes
 * any request shape, so express-validator's custom checks can call it too.
 */
export function uploadedFiles(req: object): Express.Multer.File[] {
  const { files } = req as { files?: unknown };
  return Array.isArray(files) ? (files as Express.Multer.File[]) : [];
}
