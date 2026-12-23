/** Runtime settings, read from the environment with local defaults. */
export const DEFAULT_DATABASE_URL = 'file:./dev.db';

export function databaseUrl(): string {
  return process.env.DATABASE_URL ?? DEFAULT_DATABASE_URL;
}

export function isProduction(): boolean {
  return process.env.NODE_ENV === 'production';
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
