import { Prisma, type PrismaClient } from '../generated/prisma/client.js';

type Db = PrismaClient | Prisma.TransactionClient;

/** Connections are stored once per pair, lower id first. */
export function pairOf(a: number, b: number): { userAId: number; userBId: number } {
  return a < b ? { userAId: a, userBId: b } : { userAId: b, userBId: a };
}

export async function areConnected(db: Db, a: number, b: number): Promise<boolean> {
  return (await db.connection.count({ where: pairOf(a, b) })) > 0;
}

/** Creates the mutual connection row. Throws if the pair is already connected. */
export function connect(db: Db, a: number, b: number) {
  return db.connection.create({ data: pairOf(a, b) });
}

export interface Relationship {
  self: boolean;
  connected: boolean;
  /** The viewer has a pending request to the other owner. */
  outgoing: boolean;
  /** The other owner has a pending request to the viewer. */
  incoming: boolean;
}

export async function relationship(
  db: Db,
  viewerId: number,
  otherId: number,
): Promise<Relationship> {
  if (viewerId === otherId)
    return { self: true, connected: false, outgoing: false, incoming: false };
  const [connected, requests] = await Promise.all([
    areConnected(db, viewerId, otherId),
    db.connectionRequest.findMany({
      where: {
        OR: [
          { requesterId: viewerId, recipientId: otherId },
          { requesterId: otherId, recipientId: viewerId },
        ],
      },
      select: { requesterId: true },
    }),
  ]);
  return {
    self: false,
    connected,
    outgoing: requests.some((r) => r.requesterId === viewerId),
    incoming: requests.some((r) => r.requesterId === otherId),
  };
}

export type SendRequestResult =
  | { ok: true }
  | { ok: false; reason: 'not-found' }
  | { ok: false; reason: 'self' | 'duplicate' | 'connected'; recipientName: string };

export const SEND_REQUEST_ERRORS = {
  self: () => 'You cannot send a connection request to yourself.',
  duplicate: (name: string) => `You have already sent ${name} a connection request.`,
  connected: (name: string) => `You are already connected with ${name}.`,
};

/**
 * Sends a connection request (R1, D11). A request in the other direction may
 * already be pending; that is allowed, and approving either revokes the other.
 */
export async function sendRequest(
  prisma: PrismaClient,
  requesterId: number,
  recipientId: number,
): Promise<SendRequestResult> {
  const recipient = await prisma.user.findUnique({
    where: { id: recipientId },
    select: { displayName: true },
  });
  if (!recipient) return { ok: false, reason: 'not-found' };
  const recipientName = recipient.displayName;
  if (requesterId === recipientId) return { ok: false, reason: 'self', recipientName };

  try {
    return await prisma.$transaction(async (tx) => {
      if (await areConnected(tx, requesterId, recipientId)) {
        return { ok: false, reason: 'connected', recipientName } as const;
      }
      await tx.connectionRequest.create({ data: { requesterId, recipientId } });
      return { ok: true } as const;
    });
  } catch (err) {
    // The unique (requesterId, recipientId) constraint catches duplicates, including races.
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      return { ok: false, reason: 'duplicate', recipientName };
    }
    throw err;
  }
}
