/** Runtime settings, read from the environment with local defaults. */
export const DEFAULT_DATABASE_URL = 'postgresql://linkedcat:linkedcat@localhost:5432/linkedcat_dev';

export function isProduction(): boolean {
  return process.env.NODE_ENV === 'production';
}

/** The app's database connection. On Neon this is the pooled address. */
export function databaseUrl(): string {
  const url = process.env.DATABASE_URL;
  if (url) return url;
  if (isProduction()) throw new Error('DATABASE_URL must be set in production.');
  return DEFAULT_DATABASE_URL;
}

/** The database's server, for messages. Never includes the password. */
export function databaseHost(): string {
  const url = databaseUrl();
  return (URL.canParse(url) && new URL(url).hostname) || 'an unrecognized address';
}

/** For migrations, which cannot go through a connection pooler. */
export function directDatabaseUrl(): string {
  return process.env.DIRECT_DATABASE_URL || databaseUrl();
}

const DEV_SESSION_SECRET = 'linkedcat-development-only-secret';

/** Production must set SESSION_SECRET; development and tests use a fixed value. */
export function sessionSecret(): string {
  const secret = process.env.SESSION_SECRET;
  if (secret) return secret;
  if (isProduction()) throw new Error('SESSION_SECRET must be set in production.');
  return DEV_SESSION_SECRET;
}

/**
 * The code people need to sign up, or null when anyone may. Production has to
 * choose, so a forgotten setting cannot open the site to everyone.
 */
export function inviteCode(): string | null {
  const code = process.env.INVITE_CODE?.trim();
  if (code) return code;
  if (isProduction() && process.env.OPEN_SIGNUP !== 'true') {
    throw new Error('Set INVITE_CODE, or OPEN_SIGNUP=true to let anyone sign up.');
  }
  return null;
}
