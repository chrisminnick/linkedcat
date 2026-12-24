import type { PrismaClient } from '../generated/prisma/client.js';
import { ownerSummaries, type OwnerSearchResult } from './search.js';
import { US_STATES } from './us-states.js';

export const DIRECTORY_PAGE_SIZE = 20;

export interface PlaceCount {
  code?: string;
  name: string;
  count: number;
}

/** States that have at least one owner with a location, by state name (D4, N3). */
export async function statesWithOwners(prisma: PrismaClient): Promise<PlaceCount[]> {
  const rows = await prisma.$queryRaw<{ state: string; n: number | bigint }[]>`
    SELECT "state", COUNT(*) AS n FROM "User"
    WHERE "state" IS NOT NULL AND "city" IS NOT NULL
    GROUP BY "state"`;
  const counts = new Map(rows.map((r) => [r.state, Number(r.n)]));
  return US_STATES.filter((s) => counts.has(s.code)).map((s) => ({
    code: s.code,
    name: s.name,
    count: counts.get(s.code) ?? 0,
  }));
}

/**
 * Cities in a state, grouping spellings that differ only in case. The name
 * shown is the first spelling in code-point order (so "Austin" before "austin").
 */
export async function citiesInState(prisma: PrismaClient, state: string): Promise<PlaceCount[]> {
  const rows = await prisma.$queryRaw<{ city: string; n: number | bigint }[]>`
    SELECT MIN("city") AS city, COUNT(*) AS n FROM "User"
    WHERE "state" = ${state} AND "city" IS NOT NULL
    GROUP BY lower("city")
    ORDER BY lower("city")`;
  return rows.map((r) => ({ name: r.city, count: Number(r.n) }));
}

export async function ownersInCity(
  prisma: PrismaClient,
  state: string,
  city: string,
  page: number,
): Promise<{ cityName: string | null; owners: OwnerSearchResult[]; hasNext: boolean }> {
  const [match] = await prisma.$queryRaw<{ city: string | null }[]>`
    SELECT MIN("city") AS city FROM "User" WHERE "state" = ${state} AND lower("city") = lower(${city}::text COLLATE "C")`;
  const ids = await prisma.$queryRaw<{ id: number | bigint }[]>`
    SELECT "id" FROM "User"
    WHERE "state" = ${state} AND lower("city") = lower(${city}::text COLLATE "C")
    ORDER BY "displayName", "id"
    LIMIT ${DIRECTORY_PAGE_SIZE + 1} OFFSET ${(page - 1) * DIRECTORY_PAGE_SIZE}`;
  const owners = await ownerSummaries(
    prisma,
    ids.slice(0, DIRECTORY_PAGE_SIZE).map((r) => Number(r.id)),
  );
  return { cityName: match?.city ?? null, owners, hasNext: ids.length > DIRECTORY_PAGE_SIZE };
}
