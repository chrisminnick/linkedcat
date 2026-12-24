/**
 * Sets a new password for an owner and signs them out everywhere.
 *
 *   NEW_PASSWORD=... npm run password:reset -- --email tom@example.com
 *
 * The password is only read from NEW_PASSWORD, which keeps it out of the
 * process list.
 */
import { parseArgs } from 'node:util';
import { resetPassword } from '../src/accounts/password-reset.js';
import { databaseHost } from '../src/config.js';
import { createPrismaClient } from '../src/db.js';

const { values } = parseArgs({ options: { email: { type: 'string' } } });

console.log(`Using the database at ${databaseHost()}.`);
const prisma = createPrismaClient();
try {
  const result = await resetPassword(prisma, {
    email: values.email ?? '',
    password: process.env.NEW_PASSWORD ?? '',
  });
  if (result.ok) {
    console.log(`Password reset for ${result.email}.`);
  } else {
    console.error('Could not reset the password:');
    for (const message of result.errors) console.error(`  - ${message}`);
    process.exitCode = 1;
  }
} finally {
  await prisma.$disconnect();
}
