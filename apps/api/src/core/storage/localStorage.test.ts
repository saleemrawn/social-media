import { existsSync } from 'node:fs';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, test } from 'vitest';
import { createLocalStorage } from './localStorage.js';

let root: string;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'odin-local-storage-'));
});

describe('createLocalStorage', () => {
  test('writes an object under its key, creating the folder', async () => {
    const storage = createLocalStorage(root);

    await storage.putObject('avatars/a.webp', Buffer.from('image'), 'image/webp');

    expect(await readFile(join(root, 'avatars', 'a.webp'), 'utf8')).toBe('image');
  });

  test('replaces an object stored under the same key', async () => {
    const storage = createLocalStorage(root);
    await storage.putObject('avatars/a.webp', Buffer.from('old'), 'image/webp');

    await storage.putObject('avatars/a.webp', Buffer.from('new'), 'image/webp');

    expect(await readFile(join(root, 'avatars', 'a.webp'), 'utf8')).toBe('new');
  });

  test('deletes an object', async () => {
    const storage = createLocalStorage(root);
    await storage.putObject('posts/a.webp', Buffer.from('image'), 'image/webp');

    await storage.deleteObject('posts/a.webp');

    expect(existsSync(join(root, 'posts', 'a.webp'))).toBe(false);
  });

  test('treats deleting a missing object as done', async () => {
    const storage = createLocalStorage(root);

    await expect(storage.deleteObject('posts/missing.webp')).resolves.toBeUndefined();
  });

  test.each(['keep.txt', 'avatars/../keep.txt', '../keep.txt', 'avatars/nested/a.webp', ''])(
    'refuses the key %j, which is not one file inside one folder',
    async (key) => {
      const storage = createLocalStorage(root);
      await writeFile(join(root, 'keep.txt'), 'keep me');

      await expect(storage.deleteObject(key)).rejects.toThrow('Invalid object key');
      await expect(storage.putObject(key, Buffer.from('x'), 'image/webp')).rejects.toThrow(
        'Invalid object key',
      );
      expect(await readFile(join(root, 'keep.txt'), 'utf8')).toBe('keep me');
    },
  );

  test('serves objects under /uploads', () => {
    expect(createLocalStorage(root).publicUrl('avatars/a.webp')).toBe('/uploads/avatars/a.webp');
  });
});
