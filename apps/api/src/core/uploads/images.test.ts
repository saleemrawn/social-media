import sharp, { type FormatEnum } from 'sharp';
import { describe, expect, test } from 'vitest';
import { AppError } from '../errors.js';
import { processImage, type ImageProcessing } from './images.js';

function image(format: keyof FormatEnum, width = 300, height = 200): Promise<Buffer> {
  const pipeline = sharp({
    create: { width, height, channels: 3, background: { r: 51, g: 102, b: 204 } },
  });
  const withExif =
    format === 'jpeg' ? pipeline.withExif({ IFD0: { Copyright: 'secret' } }) : pipeline;
  return withExif.toFormat(format).toBuffer();
}

const PROCESSING: ImageProcessing = {
  resize: (pipeline) => pipeline.resize(100, 100, { fit: 'inside' }),
  invalidType: () => new AppError('VALIDATION_ERROR', 'bad type'),
  unreadable: () => new AppError('VALIDATION_ERROR', 'unreadable'),
};

describe('processImage', () => {
  test.each(['jpeg', 'png', 'webp'] as const)(
    'converts a %s to a WebP without metadata and reports its size',
    async (format) => {
      const result = await processImage(await image(format), PROCESSING);

      expect(result).toMatchObject({ width: 100, height: 67 });
      const metadata = await sharp(result.data).metadata();
      expect(metadata).toMatchObject({ format: 'webp', width: 100, height: 67 });
      expect(metadata.exif).toBeUndefined();
    },
  );

  test('applies the EXIF orientation before resizing', async () => {
    const rotated = await sharp(await image('jpeg', 300, 200))
      .withMetadata({ orientation: 6 })
      .toBuffer();

    const result = await processImage(rotated, PROCESSING);

    expect(result).toMatchObject({ width: 67, height: 100 });
  });

  test.each([
    ['a GIF', () => image('gif'), 'bad type'],
    ['text bytes', () => Promise.resolve(Buffer.from('not an image')), 'bad type'],
    [
      'a JPEG cut off mid-image',
      async () => {
        const file = await image('jpeg', 1600, 1200);
        return file.subarray(0, Math.floor(file.length / 2));
      },
      'unreadable',
    ],
  ])('refuses %s with the caller error', async (_case, makeFile, message) => {
    await expect(processImage(await makeFile(), PROCESSING)).rejects.toThrow(message);
  });
});
