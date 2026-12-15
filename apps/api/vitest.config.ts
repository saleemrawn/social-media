import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { TEST_UPLOAD_DIR } from './test/paths.js';

export default defineConfig({
  resolve: {
    alias: {
      '@odin/shared': fileURLToPath(new URL('../../packages/shared/src/index.ts', import.meta.url)),
    },
  },
  test: {
    include: ['src/**/*.test.ts', 'test/**/*.test.ts'],
    // The environment wins over apps/api/.env, so a bucket set there is never touched by a test.
    env: { NODE_ENV: 'test', STORAGE_DRIVER: 'local', UPLOAD_DIR: TEST_UPLOAD_DIR },
    globalSetup: ['./test/global-setup.ts'],
    setupFiles: ['./test/setup.ts'],
    // Every test file shares one database that is truncated between tests.
    fileParallelism: false,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['src/**/*.test.ts', 'src/generated/**', 'src/server.ts'],
      thresholds: { lines: 80, functions: 80, branches: 80, statements: 80 },
    },
  },
});
