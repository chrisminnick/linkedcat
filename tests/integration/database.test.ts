import { setTimeout as sleep } from 'node:timers/promises';
import pg from 'pg';
import { afterAll, describe, expect, it } from 'vitest';
import { databaseUrl } from '../../src/config.js';
import { createPrismaClient } from '../../src/db.js';

const prisma = createPrismaClient();
afterAll(() => prisma.$disconnect());

describe('database connection', () => {
  // Neon closes idle connections when it suspends.
  it('recovers when the server closes idle connections', async () => {
    await prisma.user.count();
    const admin = new pg.Client({ connectionString: databaseUrl() });
    await admin.connect();
    const { rowCount } = await admin.query(
      `SELECT pg_terminate_backend(pid) FROM pg_stat_activity
       WHERE datname = current_database() AND pid <> pg_backend_pid()`,
    );
    await admin.end();
    expect(rowCount).toBeGreaterThan(0);
    await sleep(200);
    await expect(prisma.user.count()).resolves.toBeTypeOf('number');
  });
});
