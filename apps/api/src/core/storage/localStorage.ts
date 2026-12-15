import { mkdir, unlink, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import type { ObjectStorage } from './storage.js';

/** The local driver serves `{root}/{key}` from this path (spec section 9). */
export const LOCAL_UPLOADS_PATH = '/uploads';
/** Every key is one file inside one folder: `avatars/{file}`, `posts/{file}`. */
const KEY_SEGMENTS = 2;

/**
 * The file a key names, but only when it is one file directly inside one folder of `root`. A key
 * that climbs out (`avatars/../x`), nests deeper or names `root` itself throws, so a bad stored
 * path can never touch a file elsewhere.
 */
function fileFor(root: string, key: string): string {
  const file = resolve(root, key);
  const inside = relative(root, file);
  const segments = inside.split(sep);
  if (
    isAbsolute(inside) ||
    segments.length !== KEY_SEGMENTS ||
    segments.some((segment) => segment === '' || segment === '..')
  ) {
    throw new Error(`Invalid object key: ${JSON.stringify(key)}`);
  }
  return file;
}

/**
 * Files under `root` (`UPLOAD_DIR`), for development, tests and E2E. Express serves them; the
 * content type comes from the `.webp` extension, so `putObject` doesn't store it.
 */
export function createLocalStorage(root: string): ObjectStorage {
  return {
    async putObject(key, body) {
      const file = fileFor(root, key);
      await mkdir(dirname(file), { recursive: true });
      await writeFile(file, body);
    },
    async deleteObject(key) {
      const file = fileFor(root, key);
      try {
        await unlink(file);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      }
    },
    publicUrl: (key) => `${LOCAL_UPLOADS_PATH}/${key}`,
  };
}
