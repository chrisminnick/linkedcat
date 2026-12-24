import pg from 'pg';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

export function testDatabaseUrl(): string {
  return (
    process.env.TEST_DATABASE_URL ||
    'postgresql://linkedcat:linkedcat@localhost:5432/linkedcat_test'
  );
}

export function e2eDatabaseUrl(): string {
  return (
    process.env.E2E_DATABASE_URL || 'postgresql://linkedcat:linkedcat@localhost:5432/linkedcat_e2e'
  );
}

const databaseName = (url: URL) => decodeURIComponent(url.pathname.slice(1));

/**
 * Throws unless the URL is a local database named for testing, so that no test
 * command can wipe real data. The message leaves out the URL, which may hold a
 * password.
 */
export function assertDisposableDatabase(url: string): void {
  const parsed = URL.canParse(url) ? new URL(url) : null;
  const ok =
    parsed !== null &&
    LOCAL_HOSTS.has(parsed.hostname) &&
    // These parameters override the host in the address.
    !parsed.searchParams.has('host') &&
    !parsed.searchParams.has('hostaddr') &&
    /_(test|e2e)$/.test(databaseName(parsed));
  if (!ok) {
    throw new Error(
      'Refusing to wipe this database: it must be on localhost and its name must end in _test or _e2e.',
    );
  }
}

/** Drops and recreates a test database, leaving it empty. */
export async function recreateDatabase(url: string): Promise<void> {
  assertDisposableDatabase(url);
  const server = new URL(url);
  const name = pg.escapeIdentifier(databaseName(server));
  server.pathname = '/postgres';
  const client = new pg.Client({ connectionString: server.href });
  await client.connect();
  try {
    await client.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
    await client.query(`CREATE DATABASE ${name}`);
  } finally {
    await client.end();
  }
}
