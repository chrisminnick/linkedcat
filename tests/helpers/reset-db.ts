import type { PrismaClient } from '../../src/generated/prisma/client.js';

/**
 * Deletes every row from every application table, keeping the schema and
 * Prisma's migration history. Tests call this to start from an empty database.
 */
export async function resetDatabase(prisma: PrismaClient): Promise<void> {
  const tables = await prisma.$queryRawUnsafe<{ name: string }[]>(
    "SELECT name FROM sqlite_master WHERE type = 'table' " +
      "AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_prisma_%'",
  );
  await prisma.$executeRawUnsafe('PRAGMA foreign_keys = OFF');
  try {
    for (const { name } of tables) {
      await prisma.$executeRawUnsafe(`DELETE FROM "${name.replaceAll('"', '""')}"`);
    }
  } finally {
    await prisma.$executeRawUnsafe('PRAGMA foreign_keys = ON');
  }
}
