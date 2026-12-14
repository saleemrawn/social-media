import { execFileSync } from 'node:child_process';
import { e2eDatabaseUrl, ROOT_DIR, SEED_PASSWORD } from './env';

/**
 * Migrates and seeds the E2E database before any test runs. The seed empties every table
 * first, so each run starts from the same data.
 */
export default function globalSetup(): void {
  const env = { ...process.env, DATABASE_URL: e2eDatabaseUrl(), SEED_PASSWORD };
  const run = (args: string[]) =>
    execFileSync('npm', args, { cwd: ROOT_DIR, env, stdio: 'inherit' });

  run(['exec', '--workspace=@odin/api', '--', 'prisma', 'migrate', 'deploy']);
  run(['run', 'db:seed']);
}
