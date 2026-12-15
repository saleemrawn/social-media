import { defineConfig, devices } from '@playwright/test';
import {
  E2E_API_PORT,
  E2E_API_URL,
  E2E_MAIL_HOST,
  E2E_MAIL_PORT,
  E2E_MAIL_URL,
  E2E_SMTP_PORT,
  E2E_UPLOAD_DIR,
  E2E_WEB_PORT,
  E2E_WEB_URL,
  e2eDatabaseUrl,
  ROOT_DIR,
} from './env';

const isCI = Boolean(process.env.CI);
const SERVER_START_TIMEOUT_MS = 120_000;
/** The E2E API's login limit (`RATE_LIMIT_LOGIN`, as `<requests>/<window>`). */
const E2E_LOGIN_RATE_LIMIT = '50/15m';
/** The E2E API's refresh limit (`RATE_LIMIT_REFRESH`): every page load refreshes once. */
const E2E_REFRESH_RATE_LIMIT = '300/15m';

/**
 * E2E against the dev servers (spec section 14), on their own ports and the seeded
 * `DATABASE_URL_E2E` database. Run with `npm run test:e2e`.
 */
export default defineConfig({
  testDir: '.',
  outputDir: './test-results',
  globalSetup: './global-setup.ts',
  // One shared, seeded database: flows run one at a time.
  fullyParallel: false,
  workers: 1,
  forbidOnly: isCI,
  retries: isCI ? 2 : 0,
  reporter: [['list'], ['html', { outputFolder: './playwright-report', open: 'never' }]],
  use: {
    baseURL: E2E_WEB_URL,
    trace: 'on-first-retry',
  },
  // Servers start before globalSetup. That is safe: the API makes no database queries until a
  // request arrives, and globalSetup has migrated and seeded by the time the tests run.
  webServer: [
    {
      name: 'api',
      command: 'npm run dev --workspace=@odin/api',
      cwd: ROOT_DIR,
      url: `${E2E_API_URL}/api/health`,
      env: {
        PORT: String(E2E_API_PORT),
        DATABASE_URL: e2eDatabaseUrl(),
        APP_URL: E2E_WEB_URL,
        SMTP_HOST: E2E_MAIL_HOST,
        SMTP_PORT: String(E2E_SMTP_PORT),
        // Never the bucket apps/api/.env may name.
        STORAGE_DRIVER: 'local',
        UPLOAD_DIR: E2E_UPLOAD_DIR,
        // Specs log the seeded users in many times per run, far past the real 5 / 15 min per
        // identifier, and load more pages from one IP than the real 60 refreshes / 15 min
        // (spec section 10). The API tests cover the real limits.
        RATE_LIMIT_LOGIN: E2E_LOGIN_RATE_LIMIT,
        RATE_LIMIT_REFRESH: E2E_REFRESH_RATE_LIMIT,
      },
      reuseExistingServer: !isCI,
      timeout: SERVER_START_TIMEOUT_MS,
    },
    {
      name: 'web',
      // Vite refuses a second dev server per project unless told to; a running `npm run dev`
      // on its own port is fine to sit beside.
      command: `npm run dev --workspace=@odin/web -- --port ${E2E_WEB_PORT} --strictPort --bypass-lock`,
      cwd: ROOT_DIR,
      url: E2E_WEB_URL,
      env: { API_PROXY_TARGET: E2E_API_URL },
      reuseExistingServer: !isCI,
      timeout: SERVER_START_TIMEOUT_MS,
    },
    {
      // Mailpit (spec section 13) catches the API's mail; flows read links through its REST API.
      name: 'mail',
      command: [
        'mailpit',
        `--listen ${E2E_MAIL_HOST}:${E2E_MAIL_PORT}`,
        `--smtp ${E2E_MAIL_HOST}:${E2E_SMTP_PORT}`,
        '--disable-version-check',
      ].join(' '),
      url: `${E2E_MAIL_URL}/api/v1/info`,
      reuseExistingServer: !isCI,
      timeout: SERVER_START_TIMEOUT_MS,
    },
  ],
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
});
