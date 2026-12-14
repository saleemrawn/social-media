import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AVATAR_DIR, avatarsDir, processAvatar } from '../../src/features/users/avatar.js';
import type { SeedUser } from './users.js';

/** One photo per seeded user, named after their display name (see `avatarSourceName`). */
const SOURCE_DIR = fileURLToPath(new URL('./avatars/', import.meta.url));
/** Seeded avatars get a fixed name, so a re-run overwrites them instead of adding files. */
const SEEDED_FILE_SUFFIX = 'seed';

/** `Dr. Arthur Sauer` → `dr._arthur_sauer.png`. */
export function avatarSourceName(displayName: string): string {
  return `${displayName.toLowerCase().replaceAll(' ', '_')}.png`;
}

/** Processes a user's photo like an upload (spec section 9) and returns its stored path. */
async function seedAvatar(user: SeedUser, source: string): Promise<string> {
  const image = await processAvatar(await readFile(source));
  const fileName = `${user.id}-${SEEDED_FILE_SUFFIX}.webp`;
  await writeFile(join(avatarsDir(), fileName), image);
  return `${AVATAR_DIR}/${fileName}`;
}

/** Gives every user with a photo in `seed/avatars/` that avatar; the rest keep the initials. */
export async function withSeedAvatars(users: readonly SeedUser[]): Promise<SeedUser[]> {
  await mkdir(avatarsDir(), { recursive: true });
  return Promise.all(
    users.map(async (user) => {
      const source = join(SOURCE_DIR, avatarSourceName(user.displayName));
      if (!existsSync(source)) return user;
      return { ...user, avatarPath: await seedAvatar(user, source) };
    }),
  );
}
