import { parseId } from '../ids.js';
import type { PrismaClient } from '../generated/prisma/client.js';
import { checkSpam, type SpamOptions } from '../moderation/spam.js';
import { STATUS_PENDING, STATUS_PUBLISHED } from '../updates/updates.js';
import { isAdmin } from '../accounts/roles.js';
import {
  validateListing,
  type ListingErrors,
  type ListingInput,
  type ListingValue,
} from './validation.js';

const spamText = (l: { name: string; description: string; url?: string | null }) =>
  [l.name, l.description, l.url ?? ''].join('\n').trim();

export type CreateListingResult =
  { ok: true; id: number; status: string } | { ok: false; errors: ListingErrors };

type Checked = { ok: true; value: ListingValue } | { ok: false; errors: ListingErrors };

/** Field validation (D5) plus a check that the category exists. */
async function checkInput(prisma: PrismaClient, input: ListingInput): Promise<Checked> {
  const result = validateListing(input);
  const errors: ListingErrors = result.ok ? {} : { ...result.errors };
  const categoryId = parseId(input.categoryId);
  if (
    categoryId &&
    !errors.categoryId &&
    !(await prisma.category.findUnique({ where: { id: categoryId } }))
  ) {
    errors.categoryId = ['Choose a category from the list.'];
  }
  if (!result.ok || Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, value: result.value };
}

/** D7: compares against the owner's listings from the last 24 hours, except `excludeId`. */
async function spamVerdict(
  prisma: PrismaClient,
  ownerId: number,
  value: ListingValue,
  options: SpamOptions,
  excludeId?: number,
) {
  const now = (options.now ?? (() => new Date()))();
  const recent = await prisma.listing.findMany({
    where: {
      ownerId,
      createdAt: { gte: new Date(now.getTime() - 24 * 60 * 60_000) },
      ...(excludeId ? { id: { not: excludeId } } : {}),
    },
    select: { name: true, description: true, url: true, createdAt: true },
  });
  const spam = checkSpam(
    spamText(value),
    recent.map((r) => ({ text: spamText(r), createdAt: r.createdAt })),
    { ...options, now: () => now },
  );
  return {
    status: spam.likelySpam ? STATUS_PENDING : STATUS_PUBLISHED,
    spamReasons: spam.likelySpam ? JSON.stringify(spam.reasons) : null,
  };
}

/** Creates a listing (D5), held for review when it looks like spam (D7). */
export async function createListing(
  prisma: PrismaClient,
  ownerId: number,
  input: ListingInput,
  options: SpamOptions = {},
): Promise<CreateListingResult> {
  const checked = await checkInput(prisma, input);
  if (!checked.ok) return checked;
  const verdict = await spamVerdict(prisma, ownerId, checked.value, options);
  const listing = await prisma.listing.create({
    data: { ...checked.value, ownerId, ...verdict },
  });
  return { ok: true, id: listing.id, status: verdict.status };
}

export interface Actor {
  id: number;
  role: string;
}

/** D5: owners manage their own listings; admins manage any listing. */
export function canManage(listing: { ownerId: number }, actor: Actor): boolean {
  return listing.ownerId === actor.id || isAdmin(actor);
}

export type ListingChange =
  | { ok: true; status: string }
  | { ok: false; reason: 'not-found' | 'forbidden' }
  | { ok: false; reason: 'invalid'; errors: ListingErrors };

/**
 * Decision N6: an owner's edit re-runs the spam check (ignoring the listing
 * itself) and the status follows the new text; an admin's edit of someone
 * else's listing skips the check and leaves the status alone.
 */
export async function editListing(
  prisma: PrismaClient,
  id: number,
  actor: Actor,
  input: ListingInput,
  options: SpamOptions = {},
): Promise<ListingChange> {
  const listing = await prisma.listing.findUnique({ where: { id } });
  if (!listing) return { ok: false, reason: 'not-found' };
  if (!canManage(listing, actor)) return { ok: false, reason: 'forbidden' };
  const checked = await checkInput(prisma, input);
  if (!checked.ok) return { ok: false, reason: 'invalid', errors: checked.errors };

  const byOwner = listing.ownerId === actor.id;
  const verdict = byOwner
    ? await spamVerdict(prisma, listing.ownerId, checked.value, options, id)
    : { status: listing.status, spamReasons: listing.spamReasons };
  await prisma.listing.update({ where: { id }, data: { ...checked.value, ...verdict } });
  return { ok: true, status: verdict.status };
}

export async function deleteListing(
  prisma: PrismaClient,
  id: number,
  actor: Actor,
): Promise<{ ok: true } | { ok: false; reason: 'not-found' | 'forbidden' }> {
  const listing = await prisma.listing.findUnique({ where: { id } });
  if (!listing) return { ok: false, reason: 'not-found' };
  if (!canManage(listing, actor)) return { ok: false, reason: 'forbidden' };
  // A second click may already have deleted it.
  const { count } = await prisma.listing.deleteMany({ where: { id } });
  return count > 0 ? { ok: true } : { ok: false, reason: 'not-found' };
}

export function findListing(prisma: PrismaClient, id: number) {
  return prisma.listing.findUnique({ where: { id } });
}

/** The stored listing as form values. */
export function formValues(listing: {
  name: string;
  categoryId: number;
  description: string;
  state: string | null;
  city: string | null;
  url: string | null;
}): ListingInput {
  return {
    name: listing.name,
    categoryId: String(listing.categoryId),
    description: listing.description,
    state: listing.state ?? '',
    city: listing.city ?? '',
    url: listing.url ?? '',
  };
}
