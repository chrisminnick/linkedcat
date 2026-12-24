import { execSync } from 'node:child_process';
import { recreateDatabase, testDatabaseUrl } from './helpers/disposable-db.js';

/** Recreates the test database from migrations before the test run. */
export default async function setup(): Promise<void> {
  const url = testDatabaseUrl();
  await recreateDatabase(url);
  execSync('npx prisma migrate deploy', {
    stdio: 'inherit',
    env: { ...process.env, DATABASE_URL: url, DIRECT_DATABASE_URL: url },
  });
}
