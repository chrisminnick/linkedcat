import { createPrismaClient } from '../src/db.js';

/**
 * Seeds reference data. Must be safe to run more than once.
 * Categories (T19) and other reference data are added by later tasks.
 */
async function main(): Promise<void> {
  const prisma = createPrismaClient();
  try {
    await prisma.$queryRawUnsafe('SELECT 1');
    console.log('Seed complete: nothing to seed yet.');
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
