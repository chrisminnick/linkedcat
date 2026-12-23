import type { PrismaClient } from '../generated/prisma/client.js';
import { checkSpam, type SpamOptions } from '../moderation/spam.js';
import { STATUS_PENDING, STATUS_PUBLISHED } from '../updates/updates.js';
import { validateListing, type ListingErrors, type ListingInput } from './validation.js';

const spamText = (l: { name: string; description: string; url?: string | null }) =>
  [l.name, l.description, l.url ?? ''].join('\n').trim();

export type CreateListingResult =
  { ok: true; id: number; status: string } | { ok: false; errors: ListingErrors };

/** Creates a listing (D5), held for review when it looks like spam (D7). */
export async function createListing(
  prisma: PrismaClient,
  ownerId: number,
  input: ListingInput,
  options: SpamOptions = {},
): Promise<CreateListingResult> {
  const result = validateListing(input);
  const errors: ListingErrors = result.ok ? {} : { ...result.errors };
  const categoryId = /^\d+$/.test(input.categoryId) ? Number(input.categoryId) : null;
  if (
    categoryId &&
    !errors.categoryId &&
    !(await prisma.category.findUnique({ where: { id: categoryId } }))
  ) {
    errors.categoryId = ['Choose a category from the list.'];
  }
  if (!result.ok || Object.keys(errors).length > 0) return { ok: false, errors };

  const value = result.value;
  const now = (options.now ?? (() => new Date()))();
  const recent = await prisma.listing.findMany({
    where: { ownerId, createdAt: { gte: new Date(now.getTime() - 24 * 60 * 60_000) } },
    select: { name: true, description: true, url: true, createdAt: true },
  });
  const spam = checkSpam(
    spamText(value),
    recent.map((r) => ({ text: spamText(r), createdAt: r.createdAt })),
    { ...options, now: () => now },
  );
  const status = spam.likelySpam ? STATUS_PENDING : STATUS_PUBLISHED;
  const listing = await prisma.listing.create({
    data: {
      ...value,
      ownerId,
      status,
      spamReasons: spam.likelySpam ? JSON.stringify(spam.reasons) : null,
    },
  });
  return { ok: true, id: listing.id, status };
}
