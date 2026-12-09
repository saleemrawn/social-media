import { execFileSync } from 'node:child_process';
import { existsSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { TEST_UPLOAD_DIR } from './paths.js';

const API_ROOT = fileURLToPath(new URL('..', import.meta.url));
const ENV_FILE = fileURLToPath(new URL('../.env', import.meta.url));

/** Applies migrations to the test database and empties the test upload dir, once per run. */
export default function setup(): void {
  if (existsSync(ENV_FILE)) process.loadEnvFile(ENV_FILE);
  const testUrl = process.env.DATABASE_URL_TEST;
  if (!testUrl) throw new Error('DATABASE_URL_TEST must be set to run the API tests');

  execFileSync('npx', ['prisma', 'migrate', 'deploy'], {
    cwd: API_ROOT,
    env: { ...process.env, DATABASE_URL: testUrl },
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  rmSync(TEST_UPLOAD_DIR, { recursive: true, force: true });
}
