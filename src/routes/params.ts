import { parseId } from '../ids.js';

export { parseId };

const MAX_PAGE = 100_000;

/** A 1-based page number from a query string; defaults to 1. */
export function pageNumber(value: unknown): number {
  const page = typeof value === 'string' ? parseId(value) : null;
  return Math.min(page ?? 1, MAX_PAGE);
}
