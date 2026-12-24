import { databaseHost } from '../src/config.js';
import { createPrismaClient } from '../src/db.js';
import { seedCategories } from '../src/listings/categories.js';

/** Seeds reference data. Safe to run more than once. */
async function main(): Promise<void> {
  console.log(`Using the database at ${databaseHost()}.`);
  const prisma = createPrismaClient();
  try {
    const { topLevel, subcategories } = await seedCategories(prisma);
    console.log(`Seed complete: ${topLevel} top-level categories, ${subcategories} subcategories.`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
