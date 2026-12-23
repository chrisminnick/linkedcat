import type { PrismaClient } from '../generated/prisma/client.js';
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
export function recentUpdatesBy(prisma: PrismaClient, authorId: number, now: Date) {
  return prisma.update.findMany({
    where: { authorId, createdAt: { gte: new Date(now.getTime() - 24 * 60 * 60_000) } },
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
      author: { select: { id: true, displayName: true } },
    },
  });
}
