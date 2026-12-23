import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createPrismaClient } from '../../src/db.js';
import { resetDatabase } from '../helpers/reset-db.js';

// Feature tables arrive in later tasks, so this test makes its own scratch
// table to prove the helper empties every application table.
const prisma = createPrismaClient();

beforeAll(async () => {
  await prisma.$executeRawUnsafe(
    'CREATE TABLE IF NOT EXISTS reset_probe (id INTEGER PRIMARY KEY, label TEXT)',
  );
});

afterAll(async () => {
  await prisma.$executeRawUnsafe('DROP TABLE IF EXISTS reset_probe');
  await prisma.$disconnect();
});

async function probeCount(): Promise<number> {
  const rows = await prisma.$queryRawUnsafe<{ n: number | bigint }[]>(
    'SELECT COUNT(*) AS n FROM reset_probe',
  );
  return Number(rows[0]?.n ?? -1);
}

describe('resetDatabase', () => {
  it('first test writes a row, then reset empties the table', async () => {
    await prisma.$executeRawUnsafe("INSERT INTO reset_probe (label) VALUES ('first')");
    expect(await probeCount()).toBe(1);
    await resetDatabase(prisma);
    expect(await probeCount()).toBe(0);
  });

  it('second test starts from an empty table', async () => {
    expect(await probeCount()).toBe(0);
  });

  it('keeps the migration history', async () => {
    await resetDatabase(prisma);
    const rows = await prisma.$queryRawUnsafe<{ n: number | bigint }[]>(
      'SELECT COUNT(*) AS n FROM _prisma_migrations',
    );
    expect(Number(rows[0]?.n)).toBeGreaterThan(0);
  });
});
