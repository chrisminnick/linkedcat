import { defineConfig, devices } from '@playwright/test';
import { e2eDatabaseUrl } from './tests/helpers/disposable-db.js';

const port = Number(process.env.E2E_PORT ?? 3100);

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: `http://localhost:${port}`,
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'npm run e2e:server',
    url: `http://localhost:${port}/health`,
    // Both URLs are set so a hosted address in the shell is never used.
    env: {
      PORT: String(port),
      DATABASE_URL: e2eDatabaseUrl(),
      DIRECT_DATABASE_URL: e2eDatabaseUrl(),
      INVITE_CODE: '',
      UPLOAD_DIR: 'e2e-uploads',
    },
    reuseExistingServer: false,
    timeout: 30_000,
  },
});
