import { defineConfig, devices } from '@playwright/test';
import {
  E2E_API_PORT,
  E2E_API_URL,
  E2E_MAIL_HOST,
  E2E_MAIL_PORT,
  E2E_MAIL_URL,
  E2E_SMTP_PORT,
  E2E_WEB_PORT,
  E2E_WEB_URL,
  e2eDatabaseUrl,
  ROOT_DIR,
} from './env';

const isCI = Boolean(process.env.CI);
const SERVER_START_TIMEOUT_MS = 120_000;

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
