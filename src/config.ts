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

/** Where uploaded profile photos are stored. Defaults to ./uploads. */
export function uploadDir(): string {
  return process.env.UPLOAD_DIR ?? 'uploads';
}
