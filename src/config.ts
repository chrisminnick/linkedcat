/** Runtime settings, read from the environment with local defaults. */
export const DEFAULT_DATABASE_URL = 'file:./dev.db';

export function databaseUrl(): string {
  return process.env.DATABASE_URL ?? DEFAULT_DATABASE_URL;
}
