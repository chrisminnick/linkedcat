import type { PrismaClient } from '../generated/prisma/client.js';
import { parseId } from '../ids.js';
import { formatLocation } from '../profiles/format.js';
import { canManage } from './listings.js';
import { STATUS_PUBLISHED } from '../updates/updates.js';

export const LISTINGS_PAGE_SIZE = 20;

/** "Pet services › Grooming", or just "Pet services" for a top-level category. */
export function categoryPath(category: { name: string; parent: { name: string } | null }): string {
  return category.parent ? `${category.parent.name} › ${category.name}` : category.name;
}

export interface BrowseFilter {
  /** null: no filter; 'unknown': a category id that doesn't exist. */
  category: { id: number; path: string } | 'unknown' | null;
}

/** Resolves the raw ?category= value. */
export async function resolveCategoryFilter(
  prisma: PrismaClient,
  raw: unknown,
): Promise<BrowseFilter['category']> {
  if (raw === undefined || raw === '') return null;
  const id = typeof raw === 'string' ? parseId(raw) : null;
  const category = id
    ? await prisma.category.findUnique({ where: { id }, include: { parent: true } })
    : null;
  return category ? { id: category.id, path: categoryPath(category) } : 'unknown';
}

/**
 * Published listings, newest first. Decision D6 / A27: a top-level category
 * matches its own listings and its subcategories'; a subcategory matches only
 * its own.
 */
export async function browseListings(
  prisma: PrismaClient,
  filter: BrowseFilter['category'],
  page: number,
) {
  if (filter === 'unknown') return { listings: [], total: 0, hasNext: false };
  const where = {
    status: STATUS_PUBLISHED,
    ...(filter ? { OR: [{ categoryId: filter.id }, { category: { parentId: filter.id } }] } : {}),
  };
  const [rows, total] = await Promise.all([
    prisma.listing.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: (page - 1) * LISTINGS_PAGE_SIZE,
      take: LISTINGS_PAGE_SIZE + 1,
      include: { category: { include: { parent: true } } },
    }),
    prisma.listing.count({ where }),
  ]);
  return {
    listings: rows.slice(0, LISTINGS_PAGE_SIZE).map((l) => ({
      id: l.id,
      name: l.name,
      category: categoryPath(l.category),
      location: formatLocation(l.city, l.state),
    })),
    total,
    hasNext: rows.length > LISTINGS_PAGE_SIZE,
  };
}

/** Top-level categories, in the order they were added, for the home page. */
export function topCategories(prisma: PrismaClient) {
  return prisma.category.findMany({
    where: { parentId: null },
    orderBy: { id: 'asc' },
    select: { id: true, name: true },
  });
}

/** The newest published listing, or null. */
export async function newestListing(prisma: PrismaClient) {
  const listing = await prisma.listing.findFirst({
    where: { status: STATUS_PUBLISHED },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    select: {
      id: true,
      name: true,
      city: true,
      state: true,
      category: { select: { name: true, parent: { select: { name: true } } } },
    },
  });
  return listing && { ...listing, topCategory: (listing.category.parent ?? listing.category).name };
}

/**
 * A listing's details (A25). A held listing is shown only to its author and
 * admins; for anyone else it is "not found", the same as a missing one.
 */
export async function listingDetails(
  prisma: PrismaClient,
  id: number,
  viewer: { id: number; role: string },
) {
  const listing = await prisma.listing.findUnique({
    where: { id },
    include: {
      category: { include: { parent: true } },
      owner: { select: { id: true, displayName: true } },
    },
  });
  if (!listing) return null;
  const manageable = canManage(listing, viewer);
  if (listing.status !== STATUS_PUBLISHED && !manageable) return null;
  return {
    id: listing.id,
    name: listing.name,
    description: listing.description,
    categoryId: listing.categoryId,
    category: categoryPath(listing.category),
    location: formatLocation(listing.city, listing.state),
    url: listing.url,
    owner: listing.owner,
    pending: listing.status !== STATUS_PUBLISHED,
    createdAt: listing.createdAt,
    manageable,
  };
}
