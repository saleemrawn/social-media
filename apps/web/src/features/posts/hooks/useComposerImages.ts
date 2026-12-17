import { useEffect, useRef, useState } from 'react';
import { POST_MAX_IMAGES, validatePostImageFile } from '@odin/shared';
import type { PostImageDTO } from '@odin/shared';

/** An image of the post being written or edited. */
export interface ComposerImage {
  /** Stable while the image is attached; a saved image's is its id. */
  key: string;
  /** The chosen file, or null for an image already saved with the post. */
  file: File | null;
  /** An object URL for a chosen file, else the saved image's own URL. */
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

function savedImage({ id, url, alt }: PostImageDTO): ComposerImage {
  return { key: id, file: null, previewUrl: url, alt };
}

/** Frees the object URLs of chosen files; a saved image has none. */
function releasePreviews(images: readonly ComposerImage[]): void {
  for (const { file, previewUrl } of images) if (file !== null) URL.revokeObjectURL(previewUrl);
}

const NO_IMAGES: readonly PostImageDTO[] = [];

/**
 * The images of a post being written, or edited starting from the `saved` ones (spec section
 * 11). Nothing is sent from here: the changes are staged. Each new file is checked on the client
 * first (`validatePostImageFile`, at most 4); the first file refused becomes `error`, shown
 * inline. Previews are object URLs, released when an image is removed, the images are cleared
 * or the composer unmounts.
 */
export function useComposerImages(saved: readonly PostImageDTO[] = NO_IMAGES) {
  const [images, setImages] = useState<readonly ComposerImage[]>(() => saved.map(savedImage));
  const [error, setError] = useState<string | null>(null);
  const nextKey = useRef(0);
  const imagesRef = useRef(images);

  useEffect(() => {
    imagesRef.current = images;
  }, [images]);

  useEffect(() => () => releasePreviews(imagesRef.current), []);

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
    releasePreviews(images.filter((image) => image.key === key));
    setImages((current) => current.filter((image) => image.key !== key));
    setError(null);
  }

  function setAlt(key: string, alt: string): void {
    setImages((current) => current.map((image) => (image.key === key ? { ...image, alt } : image)));
  }

  function clear(): void {
    releasePreviews(images);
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
