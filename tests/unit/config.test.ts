import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { databaseUrl, directDatabaseUrl } from '../../src/config.js';

beforeEach(() => {
  for (const name of ['DATABASE_URL', 'DIRECT_DATABASE_URL', 'NODE_ENV']) vi.stubEnv(name, '');
});
afterEach(() => vi.unstubAllEnvs());

describe('database settings', () => {
  it('uses the local database by default', () => {
    expect(databaseUrl()).toBe('postgresql://linkedcat:linkedcat@localhost:5432/linkedcat_dev');
  });

  it('requires DATABASE_URL in production', () => {
    vi.stubEnv('NODE_ENV', 'production');
    expect(() => databaseUrl()).toThrow('DATABASE_URL must be set in production.');
  });

  it('uses DIRECT_DATABASE_URL for migrations, falling back to DATABASE_URL', () => {
    vi.stubEnv('DATABASE_URL', 'postgresql://pooled/app');
    expect(directDatabaseUrl()).toBe('postgresql://pooled/app');
    vi.stubEnv('DIRECT_DATABASE_URL', 'postgresql://direct/app');
    expect(directDatabaseUrl()).toBe('postgresql://direct/app');
    expect(databaseUrl()).toBe('postgresql://pooled/app');
  });
});
