import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getStorage, WEBP_CONTENT_TYPE } from '../../src/core/storage/index.js';
import { processAvatar } from '../../src/features/users/avatar.js';
import type { SeedUser } from './users.js';

/** One photo per seeded user, named after their display name (see `avatarSourceName`). */
const SOURCE_DIR = fileURLToPath(new URL('./avatars/', import.meta.url));

/** `Dr. Arthur Sauer` → `dr._arthur_sauer.png`. */
export function avatarSourceName(displayName: string): string {
  return `${displayName.toLowerCase().replaceAll(' ', '_')}.png`;
}

/**
 * Processes a user's photo like an upload (spec section 9) and returns its storage key. Seeded
 * avatars get a fixed key, so a re-run overwrites them instead of adding objects.
 */
async function seedAvatar(user: SeedUser, source: string): Promise<string> {
  const image = await processAvatar(await readFile(source));
  const key = `avatars/${user.id}-seed.webp`;
  await getStorage().putObject(key, image, WEBP_CONTENT_TYPE);
  return key;
}

/** Gives every user with a photo in `seed/avatars/` that avatar; the rest keep the initials. */
export async function withSeedAvatars(users: readonly SeedUser[]): Promise<SeedUser[]> {
  return Promise.all(
    users.map(async (user) => {
      const source = join(SOURCE_DIR, avatarSourceName(user.displayName));
      if (!existsSync(source)) return user;
      return { ...user, avatarPath: await seedAvatar(user, source) };
    }),
  );
}
