import { useEffect, useRef, useState } from 'react';
import { POST_MAX_IMAGES, validatePostImageFile } from '@odin/shared';

/** An image chosen in the composer, previewed from an object URL until it is posted. */
export interface ComposerImage {
  /** Stable while the image is attached, for React keys and the description dialog. */
  key: string;
  file: File;
  previewUrl: string;
  alt: string;
}

const TOO_MANY = `You can add up to ${POST_MAX_IMAGES} images`;

/** The files that fit (right type and size, within the count), and the first problem, if any. */
function acceptFiles(files: readonly File[], room: number) {
  const accepted: File[] = [];
  let problem: string | null = null;
  for (const file of files) {
    const invalid = validatePostImageFile(file);
    if (invalid !== null) {
      problem ??= invalid;
    } else if (accepted.length >= room) {
      problem ??= TOO_MANY;
    } else {
      accepted.push(file);
    }
  }
  return { accepted, problem };
}

/**
 * The images attached to a post being written (spec section 11). Each is checked on the client
 * first (`validatePostImageFile`, at most 4); the first file refused becomes `error`, shown
 * inline. Previews are object URLs, released when an image is removed, the images are cleared
 * or the composer unmounts.
 */
export function useComposerImages() {
  const [images, setImages] = useState<readonly ComposerImage[]>([]);
  const [error, setError] = useState<string | null>(null);
  const nextKey = useRef(0);
  const imagesRef = useRef(images);

  useEffect(() => {
    imagesRef.current = images;
  }, [images]);

  useEffect(
    () => () => {
      for (const { previewUrl } of imagesRef.current) URL.revokeObjectURL(previewUrl);
    },
    [],
  );

  function add(files: readonly File[]): void {
    const { accepted, problem } = acceptFiles(files, POST_MAX_IMAGES - images.length);
    setError(problem);
    if (accepted.length === 0) return;
    const added = accepted.map((file) => {
      nextKey.current += 1;
      return {
        key: `image-${nextKey.current}`,
        file,
        previewUrl: URL.createObjectURL(file),
        alt: '',
      };
    });
    setImages((current) => [...current, ...added]);
  }

  function remove(key: string): void {
    const removed = images.find((image) => image.key === key);
    if (removed) URL.revokeObjectURL(removed.previewUrl);
    setImages((current) => current.filter((image) => image.key !== key));
    setError(null);
  }

  function setAlt(key: string, alt: string): void {
    setImages((current) => current.map((image) => (image.key === key ? { ...image, alt } : image)));
  }

  function clear(): void {
    for (const { previewUrl } of images) URL.revokeObjectURL(previewUrl);
    setImages([]);
    setError(null);
  }

  return {
    images,
    error,
    /** Shows an error from the server, e.g. an image it couldn't read. */
    showError: setError,
    isFull: images.length >= POST_MAX_IMAGES,
    add,
    remove,
    setAlt,
    clear,
  };
}
