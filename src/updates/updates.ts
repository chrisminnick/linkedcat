import type { PrismaClient } from '../generated/prisma/client.js';
import { connectedIds } from '../connections/connections.js';
import { checkSpam, type SpamOptions } from '../moderation/spam.js';

export const MAX_UPDATE_LENGTH = 2000;
export const STATUS_PUBLISHED = 'published';
export const STATUS_PENDING = 'pending';

/** Characters as people count them: an emoji is one. */
export const characterCount = (text: string) => [...text].length;

const formatNumber = (n: number) => n.toLocaleString('en-US');

/** Decision D1: 1 to 2,000 characters after trimming. */
export function validateUpdateText(
  raw: string,
): { ok: true; text: string } | { ok: false; error: string } {
  const text = raw.trim();
  if (!text)
    return { ok: false, error: 'Write something before posting. An update cannot be blank.' };
  const length = characterCount(text);
  if (length > MAX_UPDATE_LENGTH) {
    return {
      ok: false,
      error: `Updates can be at most ${formatNumber(MAX_UPDATE_LENGTH)} characters. This one has ${formatNumber(length)}.`,
    };
  }
  return { ok: true, text };
}

/** The author's updates from the last day, for the spam checker's duplicate and rate rules. */
export function recentUpdatesBy(
  prisma: PrismaClient,
  authorId: number,
  now: Date,
  excludeId?: number,
) {
  return prisma.update.findMany({
    where: {
      authorId,
      createdAt: { gte: new Date(now.getTime() - 24 * 60 * 60_000) },
      ...(excludeId ? { id: { not: excludeId } } : {}),
    },
    select: { text: true, createdAt: true },
  });
}

export type PublishResult =
  | { ok: true; status: typeof STATUS_PUBLISHED | typeof STATUS_PENDING }
  | { ok: false; error: string };

/** Publishes an update, or holds it for review when it looks like spam (D7). */
export async function publishUpdate(
  prisma: PrismaClient,
  authorId: number,
  raw: string,
  options: SpamOptions = {},
): Promise<PublishResult> {
  const valid = validateUpdateText(raw);
  if (!valid.ok) return valid;
  const now = (options.now ?? (() => new Date()))();
  const spam = checkSpam(valid.text, await recentUpdatesBy(prisma, authorId, now), {
    ...options,
    now: () => now,
  });
  const status = spam.likelySpam ? STATUS_PENDING : STATUS_PUBLISHED;
  await prisma.update.create({
    data: {
      authorId,
      text: valid.text,
      status,
      spamReasons: spam.likelySpam ? JSON.stringify(spam.reasons) : null,
    },
  });
  return { ok: true, status };
}

const authorFields = { select: { id: true, displayName: true, photoFilename: true } } as const;

/** An owner's own updates, newest first, including any held for review. */
export function ownUpdates(prisma: PrismaClient, authorId: number, take = 20) {
  return prisma.update.findMany({
    where: { authorId },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take,
    select: {
      id: true,
      text: true,
      status: true,
      createdAt: true,
      author: authorFields,
    },
  });
}

export type ChangeResult<T> =
  | ({ ok: true } & T)
  | { ok: false; reason: 'not-found' | 'forbidden' }
  | { ok: false; reason: 'invalid'; error: string };

/**
 * Edits an owner's own update (D1). The text gets the same validation and,
 * for owners, the same spam check as a new update (N6); the update itself is
 * left out of the duplicate rule. Its status follows the new text.
 */
export async function editUpdate(
  prisma: PrismaClient,
  updateId: number,
  authorId: number,
  raw: string,
  options: SpamOptions = {},
): Promise<ChangeResult<{ status: string }>> {
  const existing = await prisma.update.findUnique({ where: { id: updateId } });
  if (!existing) return { ok: false, reason: 'not-found' };
  if (existing.authorId !== authorId) return { ok: false, reason: 'forbidden' };
  const valid = validateUpdateText(raw);
  if (!valid.ok) return { ok: false, reason: 'invalid', error: valid.error };

  const now = (options.now ?? (() => new Date()))();
  const others = await recentUpdatesBy(prisma, authorId, now, updateId);
  const spam = checkSpam(valid.text, others, { ...options, now: () => now });
  const status = spam.likelySpam ? STATUS_PENDING : STATUS_PUBLISHED;
  await prisma.update.update({
    where: { id: updateId },
    data: {
      text: valid.text,
      status,
      spamReasons: spam.likelySpam ? JSON.stringify(spam.reasons) : null,
    },
  });
  return { ok: true, status };
}

export async function deleteUpdate(
  prisma: PrismaClient,
  updateId: number,
  authorId: number,
): Promise<ChangeResult<object>> {
  const existing = await prisma.update.findUnique({ where: { id: updateId } });
  if (!existing) return { ok: false, reason: 'not-found' };
  if (existing.authorId !== authorId) return { ok: false, reason: 'forbidden' };
  // A second click may already have deleted it.
  const { count } = await prisma.update.deleteMany({ where: { id: updateId } });
  return count > 0 ? { ok: true } : { ok: false, reason: 'not-found' };
}

export function findUpdate(prisma: PrismaClient, updateId: number) {
  return prisma.update.findUnique({ where: { id: updateId } });
}

export const FEED_PAGE_SIZE = 20;

/**
 * Decision D10: the owner's own updates (any status) plus current
 * connections' published updates, strictly newest first.
 */
export async function feedFor(prisma: PrismaClient, userId: number, page: number) {
  const connected = await connectedIds(prisma, userId);
  const rows = await prisma.update.findMany({
    where: {
      OR: [
        { authorId: userId },
        ...(connected.length ? [{ authorId: { in: connected }, status: STATUS_PUBLISHED }] : []),
      ],
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    skip: (page - 1) * FEED_PAGE_SIZE,
    take: FEED_PAGE_SIZE + 1,
    select: {
      id: true,
      text: true,
      status: true,
      createdAt: true,
      author: authorFields,
    },
  });
  return { updates: rows.slice(0, FEED_PAGE_SIZE), hasNext: rows.length > FEED_PAGE_SIZE };
}
