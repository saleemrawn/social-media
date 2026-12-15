import { afterEach, describe, expect, test, vi } from 'vitest';
import { config } from '../config.js';
import { newObjectKey } from './keys.js';
import { deleteObjectsSafely, getStorage, setStorage, type ObjectStorage } from './storage.js';

const original = getStorage();

/** A storage whose deletes go to `deleteObject`. */
function fakeStorage(
  deleteObject: ObjectStorage['deleteObject'] = () => Promise.resolve(),
): ObjectStorage {
  return {
    putObject: () => Promise.resolve(),
    deleteObject,
    publicUrl: (key) => `https://media.example.com/${key}`,
  };
}

afterEach(() => {
  setStorage(original);
  vi.restoreAllMocks();
});

describe('newObjectKey', () => {
  test('names a WebP inside the folder after its owner, with a random suffix', () => {
    const key = newObjectKey('avatars', 'user-1');

    expect(key).toMatch(/^avatars\/user-1-[0-9a-f]{16}\.webp$/);
    expect(newObjectKey('avatars', 'user-1')).not.toBe(key);
  });
});

describe('the test run', () => {
  test('stores on local disk, whatever STORAGE_DRIVER apps/api/.env sets', () => {
    expect(config.storage).toEqual({ driver: 'local' });
  });
});

describe('setStorage', () => {
  test('replaces the storage every later call uses', () => {
    const fake = fakeStorage();

    setStorage(fake);

    expect(getStorage()).toBe(fake);
  });
});

describe('deleteObjectsSafely', () => {
  test('deletes every key', async () => {
    const deleteObject = vi.fn((_key: string) => Promise.resolve());
    setStorage(fakeStorage(deleteObject));

    await deleteObjectsSafely(['posts/a.webp', 'posts/b.webp']);

    expect(deleteObject).toHaveBeenCalledWith('posts/a.webp');
    expect(deleteObject).toHaveBeenCalledWith('posts/b.webp');
  });

  test('logs a failed delete instead of rejecting, and still deletes the rest', async () => {
    const failure = new Error('bucket unavailable');
    const deleteObject = vi.fn((key: string) =>
      key === 'posts/a.webp' ? Promise.reject(failure) : Promise.resolve(),
    );
    setStorage(fakeStorage(deleteObject));
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    await expect(deleteObjectsSafely(['posts/a.webp', 'posts/b.webp'])).resolves.toBeUndefined();

    expect(deleteObject).toHaveBeenCalledWith('posts/b.webp');
    expect(log).toHaveBeenCalledWith(expect.stringContaining('posts/a.webp'), failure);
  });
});
