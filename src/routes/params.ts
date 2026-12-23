/** Parses a route id made only of digits; anything else is null. */
export function parseId(value: string | undefined): number | null {
  if (!value || !/^\d{1,15}$/.test(value)) return null;
  const id = Number(value);
  return id > 0 ? id : null;
}

/** A 1-based page number from a query string; defaults to 1. */
export function pageNumber(value: unknown): number {
  return (typeof value === 'string' && parseId(value)) || 1;
}
