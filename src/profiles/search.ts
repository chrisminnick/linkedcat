import { Prisma, type PrismaClient } from '../generated/prisma/client.js';
import { US_STATES } from './us-states.js';

export const SEARCH_MAX_LENGTH = 100;
export const SEARCH_PAGE_SIZE = 20;

/** State codes whose code equals the query, or whose name contains it (case ignored). */
export function matchingStateCodes(query: string): string[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  return US_STATES.filter(
    (s) => s.code.toLowerCase() === q || s.name.toLowerCase().includes(q),
  ).map((s) => s.code);
}

export interface OwnerSearchResult {
  id: number;
  displayName: string;
  city: string | null;
  state: string | null;
  photoFilename: string | null;
  cats: { name: string }[];
}

/**
 * Decision D4: finds owners whose owner name, cat name or city contains the
 * query, or whose state matches it. Uses strpos() rather than LIKE so % and _
 * are ordinary characters. The name columns and the query both use the "C"
 * collation, where lower() folds ASCII letters only.
 */
export async function searchOwners(
  prisma: PrismaClient,
  query: string,
  page: number,
): Promise<{ owners: OwnerSearchResult[]; hasNext: boolean }> {
  const q = query.trim();
  const states = matchingStateCodes(q);
  const needle = Prisma.sql`lower(${q}::text COLLATE "C")`;
  const stateClause = states.length
    ? Prisma.sql`OR u."state" IN (${Prisma.join(states)})`
    : Prisma.empty;
  const ids = await prisma.$queryRaw<{ id: number | bigint }[]>`
    SELECT u."id" FROM "User" u
    WHERE strpos(lower(u."displayName"), ${needle}) > 0
       OR strpos(lower(coalesce(u."city", '')), ${needle}) > 0
       OR EXISTS (
         SELECT 1 FROM "Cat" c WHERE c."ownerId" = u."id" AND strpos(lower(c."name"), ${needle}) > 0
       )
       ${stateClause}
    ORDER BY u."displayName", u."id"
    LIMIT ${SEARCH_PAGE_SIZE + 1} OFFSET ${(page - 1) * SEARCH_PAGE_SIZE}`;

  const owners = await ownerSummaries(
    prisma,
    ids.slice(0, SEARCH_PAGE_SIZE).map((r) => Number(r.id)),
  );
  return { owners, hasNext: ids.length > SEARCH_PAGE_SIZE };
}

/** Loads owners for result lists (name, location, cats), keeping the order of ids. */
export async function ownerSummaries(
  prisma: PrismaClient,
  ids: number[],
): Promise<OwnerSearchResult[]> {
  const rows = await prisma.user.findMany({
    where: { id: { in: ids } },
    select: {
      id: true,
      displayName: true,
      city: true,
      state: true,
      photoFilename: true,
      cats: { select: { name: true }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] },
    },
  });
  const byId = new Map(rows.map((r) => [r.id, r]));
  return ids.flatMap((id) => byId.get(id) ?? []);
}
