import { describe, expect, test } from 'vitest';
import { aPostImage } from '@/test/fixtures';
import type { ComposerImage } from './hooks/useComposerImages';
import { imageChanges } from './imageChanges';

const SAVED = [
  aPostImage({ id: 'i1', url: '/1.webp', alt: 'one' }),
  aPostImage({ id: 'i2', url: '/2.webp', alt: '' }),
];
const STAGED: ComposerImage[] = SAVED.map(({ id, url, alt }) => ({
  key: id,
  file: null,
  previewUrl: url,
  alt,
}));
const FILE = new File(['png'], 'new.png', { type: 'image/png' });
const ADDED: ComposerImage = { key: 'image-1', file: FILE, previewUrl: 'blob:1', alt: 'new' };

describe('imageChanges', () => {
  test('finds nothing to do when the images are as saved', () => {
    expect(imageChanges(SAVED, STAGED)).toEqual({ fields: {}, added: [], hasChanges: false });
  });

  test('lists the removed images', () => {
    expect(imageChanges(SAVED, STAGED.slice(1))).toEqual({
      fields: { removeImages: ['i1'] },
      added: [],
      hasChanges: true,
    });
  });

  test('lists only the descriptions that changed, a cleared one included', () => {
    const cleared = STAGED.map((image) => ({ ...image, alt: '' }));

    expect(imageChanges(SAVED, cleared)).toEqual({
      fields: { describeImages: [{ id: 'i1', alt: '' }] },
      added: [],
      hasChanges: true,
    });
  });

  test('lists the new images with their descriptions', () => {
    expect(imageChanges(SAVED, [...STAGED, ADDED])).toEqual({
      fields: {},
      added: [{ file: FILE, alt: 'new' }],
      hasChanges: true,
    });
  });
});
