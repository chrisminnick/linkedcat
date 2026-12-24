/**
 * Creates an admin account, or promotes an existing account to admin.
 *
 *   ADMIN_PASSWORD=... npm run admin:create -- --email ada@example.com --name Ada
 *   npm run admin:create -- --email ada@example.com --name Ada --password ...
 *
 * Prefer ADMIN_PASSWORD so the password stays out of shell history.
 */
import { parseArgs } from 'node:util';
import { createAdmin } from '../src/accounts/admin.js';
import { databaseHost } from '../src/config.js';
import { createPrismaClient } from '../src/db.js';

const { values } = parseArgs({
  options: {
    email: { type: 'string' },
    name: { type: 'string' },
    password: { type: 'string' },
  },
});

console.log(`Using the database at ${databaseHost()}.`);
const prisma = createPrismaClient();
try {
  const result = await createAdmin(prisma, {
    email: values.email ?? '',
    displayName: values.name ?? '',
    password: values.password ?? process.env.ADMIN_PASSWORD ?? '',
  });
  if (!result.ok) {
    console.error('Could not create the admin:');
    for (const messages of Object.values(result.errors)) {
      for (const message of messages ?? []) console.error(`  - ${message}`);
    }
    process.exitCode = 1;
  } else if (result.outcome === 'created') {
    console.log(`Created admin ${result.user.email}.`);
  } else if (result.outcome === 'already-admin') {
    console.log(`${result.user.email} is already an admin; nothing changed.`);
  } else {
    console.log(`Promoted existing account ${result.user.email} to admin.`);
  }
} finally {
  await prisma.$disconnect();
}
