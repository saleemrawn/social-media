import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';

/** The repo root, where npm workspace commands run. */
export const ROOT_DIR = fileURLToPath(new URL('..', import.meta.url));

/** Dedicated ports, so an E2E run never touches the `npm run dev` servers (3000 / 5173). */
export const E2E_API_PORT = 3100;
export const E2E_WEB_PORT = 5174;
export const E2E_API_URL = `http://localhost:${E2E_API_PORT}`;
export const E2E_WEB_URL = `http://localhost:${E2E_WEB_PORT}`;

/** Seeded accounts (apps/api/prisma/seed.ts): verified, all with the dev password. */
export const SEED_PASSWORD = 'password123';

const API_ENV_FILE = fileURLToPath(new URL('../apps/api/.env', import.meta.url));

/**
 * The E2E database URL: from the environment (CI), else from apps/api/.env. Only this key is
 * read from the file; the rest of the API's config stays out of the Playwright process.
 */
export function e2eDatabaseUrl(): string {
  const fromFile = existsSync(API_ENV_FILE)
    ? parseEnv(readFileSync(API_ENV_FILE, 'utf8')).DATABASE_URL_E2E
    : undefined;
  const url = process.env.DATABASE_URL_E2E ?? fromFile;
  if (!url) {
    throw new Error(
      'DATABASE_URL_E2E is not set. Add it to apps/api/.env (see .env.example) or the environment.',
    );
  }
  return url;
}
