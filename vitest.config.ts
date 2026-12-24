import { defineConfig } from 'vitest/config';
import { testDatabaseUrl } from './tests/helpers/disposable-db.js';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    globalSetup: ['tests/global-setup.ts'],
    // Both URLs are set so a hosted address in the shell is never used.
    env: {
      DATABASE_URL: testDatabaseUrl(),
      DIRECT_DATABASE_URL: testDatabaseUrl(),
      INVITE_CODE: '',
    },
    // All test files share one database, so run them one at a time.
    fileParallelism: false,
  },
});
