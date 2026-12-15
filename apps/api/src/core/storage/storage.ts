import { config, type StorageConfig } from '../config.js';
import { createLocalStorage } from './localStorage.js';
import { createS3Client, createS3Storage } from './s3Storage.js';

/**
 * Where uploaded images live (spec section 9). Objects are named by a key such as
 * `avatars/{userId}-{random}.webp`, which is all the database keeps.
 */
export interface ObjectStorage {
  /** Stores `body` under `key`, replacing any object already there. */
  putObject(key: string, body: Buffer, contentType: string): Promise<void>;
  /** Deletes the object under `key`. One that is already gone counts as deleted. */
  deleteObject(key: string): Promise<void>;
  /** The URL a browser loads the object from. */
  publicUrl(key: string): string;
}

/** The driver `STORAGE_DRIVER` picks: local disk, or an S3-compatible bucket (spec section 9). */
function createStorage(settings: StorageConfig): ObjectStorage {
  if (settings.driver === 'local') return createLocalStorage(config.uploadDir);
  return createS3Storage({
    client: createS3Client(settings),
    bucket: settings.bucket,
    publicUrl: settings.publicUrl,
  });
}

let storage: ObjectStorage = createStorage(config.storage);

export function getStorage(): ObjectStorage {
  return storage;
}

/** Replaces the storage every later call uses. Tests install a failing one. */
export function setStorage(next: ObjectStorage): void {
  storage = next;
}

/**
 * Deletes objects without ever rejecting: a failure is logged. Deletes run after the database
 * change has committed, so a storage outage must not fail a request that already succeeded.
 */
export async function deleteObjectsSafely(keys: readonly string[]): Promise<void> {
  await Promise.all(
    keys.map(async (key) => {
      try {
        await storage.deleteObject(key);
      } catch (error) {
        console.error(`[storage] Failed to delete ${key}`, error);
      }
    }),
  );
}
