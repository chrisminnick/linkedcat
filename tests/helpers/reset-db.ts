import { databaseUrl } from '../../src/config.js';
import type { PrismaClient } from '../../src/generated/prisma/client.js';
import { assertDisposableDatabase } from './disposable-db.js';

/**
 * Deletes every row from every application table, keeping the schema and
 * Prisma's migration history. Tests call this to start from an empty database.
 */
export async function resetDatabase(prisma: PrismaClient): Promise<void> {
  assertDisposableDatabase(databaseUrl());
  const tables = await prisma.$queryRawUnsafe<{ name: string }[]>(
    'SELECT quote_ident(tablename) AS name FROM pg_tables ' +
      "WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'",
  );
  if (tables.length === 0) return;
  await prisma.$executeRawUnsafe(
    `TRUNCATE ${tables.map((t) => t.name).join(', ')} RESTART IDENTITY CASCADE`,
  );
}
