import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { databaseHost, databaseUrl, directDatabaseUrl, inviteCode } from '../../src/config.js';

beforeEach(() => {
  for (const name of [
    'DATABASE_URL',
    'DIRECT_DATABASE_URL',
    'NODE_ENV',
    'INVITE_CODE',
    'OPEN_SIGNUP',
  ]) {
    vi.stubEnv(name, '');
  }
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

describe('databaseHost', () => {
  it('names the server without revealing the password', () => {
    expect(databaseHost()).toBe('localhost');
    vi.stubEnv('DATABASE_URL', 'postgresql://owner:s3cret@ep-x.us-west-2.aws.neon.tech/app');
    expect(databaseHost()).toBe('ep-x.us-west-2.aws.neon.tech');
    vi.stubEnv('DATABASE_URL', 'owner:s3cret, pasted wrongly');
    expect(databaseHost()).toBe('an unrecognized address');
  });
});

describe('sign-up settings', () => {
  it('needs no invite code by default in development', () => {
    expect(inviteCode()).toBeNull();
  });

  it('refuses to start in production with neither setting', () => {
    vi.stubEnv('NODE_ENV', 'production');
    const message = 'Set INVITE_CODE, or OPEN_SIGNUP=true to let anyone sign up.';
    expect(() => inviteCode()).toThrow(message);
    vi.stubEnv('INVITE_CODE', '   ');
    vi.stubEnv('OPEN_SIGNUP', 'yes');
    expect(() => inviteCode()).toThrow(message);
  });

  it('allows open sign-up in production when asked to', () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('OPEN_SIGNUP', 'true');
    expect(inviteCode()).toBeNull();
  });

  it('still requires the code when both are set', () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('OPEN_SIGNUP', 'true');
    vi.stubEnv('INVITE_CODE', ' purr-2027 ');
    expect(inviteCode()).toBe('purr-2027');
  });
});
