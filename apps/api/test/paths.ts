import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** UPLOAD_DIR for the test run, outside the repo; `global-setup.ts` empties it once per run. */
export const TEST_UPLOAD_DIR = join(tmpdir(), 'odin-api-test-uploads');
