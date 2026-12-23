import { execSync } from 'node:child_process';
import { rmSync } from 'node:fs';

export const TEST_DATABASE_FILE = 'test.db';

/** Recreates the test database from migrations before the test run. */
export default function setup(): void {
  rmSync(TEST_DATABASE_FILE, { force: true });
  execSync('npx prisma migrate deploy', {
    stdio: 'inherit',
    env: { ...process.env, DATABASE_URL: `file:./${TEST_DATABASE_FILE}` },
  });
}
