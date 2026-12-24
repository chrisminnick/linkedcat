/** The largest id an INTEGER column can hold. Bigger values make Postgres raise an error. */
export const MAX_ID = 2_147_483_647;

/** Parses a database id made only of digits; anything else is null. */
export function parseId(value: string | undefined): number | null {
  if (!value || !/^\d{1,15}$/.test(value)) return null;
  const id = Number(value);
  return id > 0 && id <= MAX_ID ? id : null;
}
