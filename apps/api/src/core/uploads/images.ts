import sharp, { type Sharp } from 'sharp';
import type { AppError } from '../errors.js';

/** The image types an upload may be (spec section 9), as sharp names them. */
const ACCEPTED_FORMATS: ReadonlySet<string> = new Set(['jpeg', 'png', 'webp']);
/** Guards against decompression bombs: a small file can still declare a huge canvas. */
const MAX_INPUT_PIXELS = 50_000_000;

export interface ImageProcessing {
  /** Crops or scales the decoded, upright image; the result is then converted to WebP. */
  readonly resize: (image: Sharp) => Sharp;
  /** The error for a file that isn't a JPEG, PNG or WebP. */
  readonly invalidType: () => AppError;
  /** The error for a truncated or corrupt file, or one over the pixel limit. */
  readonly unreadable: () => AppError;
}

export interface ProcessedImage {
  readonly data: Buffer;
  readonly width: number;
  readonly height: number;
}

async function detectFormat(upload: Buffer): Promise<string | undefined> {
  try {
    return (await sharp(upload).metadata()).format;
  } catch {
    return undefined;
  }
}

/**
 * Checks an upload's type by its magic bytes (never the filename or the client's MIME type),
 * applies its EXIF orientation, resizes it and converts it to WebP. sharp drops all metadata
 * (EXIF, GPS…) unless asked to keep it. Every failure is the client's file: the caller's 400.
 */
export async function processImage(
  upload: Buffer,
  processing: ImageProcessing,
): Promise<ProcessedImage> {
  const format = await detectFormat(upload);
  if (!format || !ACCEPTED_FORMATS.has(format)) throw processing.invalidType();
  try {
    const pipeline = sharp(upload, { limitInputPixels: MAX_INPUT_PIXELS }).autoOrient();
    const { data, info } = await processing
      .resize(pipeline)
      .webp()
      .toBuffer({ resolveWithObject: true });
    return { data, width: info.width, height: info.height };
  } catch {
    throw processing.unreadable();
  }
}
