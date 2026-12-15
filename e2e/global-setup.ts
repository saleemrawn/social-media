import { execFileSync } from 'node:child_process';
import { E2E_UPLOAD_DIR, e2eDatabaseUrl, ROOT_DIR, SEED_PASSWORD } from './env';

/**
 * Migrates and seeds the E2E database before any test runs. The seed empties every table
 * first, so each run starts from the same data. Its avatars go to the E2E API's upload folder.
 */
export default function globalSetup(): void {
  const env = {
    ...process.env,
    DATABASE_URL: e2eDatabaseUrl(),
    SEED_PASSWORD,
    STORAGE_DRIVER: 'local',
    UPLOAD_DIR: E2E_UPLOAD_DIR,
  };
  const run = (args: string[]) =>
    execFileSync('npm', args, { cwd: ROOT_DIR, env, stdio: 'inherit' });

  run(['exec', '--workspace=@odin/api', '--', 'prisma', 'migrate', 'deploy']);
  run(['run', 'db:seed']);
}
