import type { PrismaClient } from '../generated/prisma/client.js';
import { STATUS_PENDING, STATUS_PUBLISHED } from '../updates/updates.js';

export type ModerationKind = 'updates' | 'listings';

const reasonsOf = (json: string | null): string[] => {
  try {
    const parsed: unknown = JSON.parse(json ?? '[]');
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
};

const author = { select: { id: true, displayName: true } } as const;

/** Decision D7: everything held as likely spam, oldest first. */
export async function moderationQueue(prisma: PrismaClient) {
  const [updates, listings] = await Promise.all([
    prisma.update.findMany({
      where: { status: STATUS_PENDING },
      orderBy: { createdAt: 'asc' },
      include: { author },
    }),
    prisma.listing.findMany({
      where: { status: STATUS_PENDING },
      orderBy: { createdAt: 'asc' },
      include: { owner: author, category: true },
    }),
  ]);
  return {
    updates: updates.map((u) => ({
      id: u.id,
      text: u.text,
      author: u.author,
      createdAt: u.createdAt,
      reasons: reasonsOf(u.spamReasons),
    })),
    listings: listings.map((l) => ({
      id: l.id,
      name: l.name,
      description: l.description,
      url: l.url,
      category: l.category.name,
      author: l.owner,
      createdAt: l.createdAt,
      reasons: reasonsOf(l.spamReasons),
    })),
  };
}

export async function pendingCount(prisma: PrismaClient): Promise<number> {
  const where = { status: STATUS_PENDING };
  const [u, l] = await Promise.all([
    prisma.update.count({ where }),
    prisma.listing.count({ where }),
  ]);
  return u + l;
}

/**
 * Approve publishes a held item and clears its reasons; reject deletes it.
 * Returns false when there is no held item with that id.
 */
export async function moderate(
  prisma: PrismaClient,
  kind: ModerationKind,
  id: number,
  action: 'approve' | 'reject',
): Promise<boolean> {
  const where = { id, status: STATUS_PENDING };
  const approve = { status: STATUS_PUBLISHED, spamReasons: null };
  const { count } =
    kind === 'updates'
      ? action === 'approve'
        ? await prisma.update.updateMany({ where, data: approve })
        : await prisma.update.deleteMany({ where })
      : action === 'approve'
        ? await prisma.listing.updateMany({ where, data: approve })
        : await prisma.listing.deleteMany({ where });
  return count > 0;
}
