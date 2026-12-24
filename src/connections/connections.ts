import { Prisma, type PrismaClient } from '../generated/prisma/client.js';

type Db = PrismaClient | Prisma.TransactionClient;

/** Connections are stored once per pair, lower id first. */
export function pairOf(a: number, b: number): { userAId: number; userBId: number } {
  return a < b ? { userAId: a, userBId: b } : { userAId: b, userBId: a };
}

/**
 * Makes other requests about this pair wait until the transaction ends.
 * Without it, two owners approving each other's requests at once can deadlock.
 */
export async function lockPair(tx: Prisma.TransactionClient, a: number, b: number): Promise<void> {
  const { userAId, userBId } = pairOf(a, b);
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(${userAId}::int, ${userBId}::int)`;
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
  /** Id of that outgoing request, for the cancel button. */
  outgoingRequestId: number | null;
  /** The other owner has a pending request to the viewer. */
  incoming: boolean;
  /** Id of that incoming request, for the approve and deny buttons. */
  incomingRequestId: number | null;
}

export async function relationship(
  db: Db,
  viewerId: number,
  otherId: number,
): Promise<Relationship> {
  if (viewerId === otherId)
    return {
      self: true,
      connected: false,
      outgoing: false,
      outgoingRequestId: null,
      incoming: false,
      incomingRequestId: null,
    };
  const [connected, requests] = await Promise.all([
    areConnected(db, viewerId, otherId),
    db.connectionRequest.findMany({
      where: {
        OR: [
          { requesterId: viewerId, recipientId: otherId },
          { requesterId: otherId, recipientId: viewerId },
        ],
      },
      select: { id: true, requesterId: true },
    }),
  ]);
  return {
    self: false,
    connected,
    outgoing: requests.some((r) => r.requesterId === viewerId),
    outgoingRequestId: requests.find((r) => r.requesterId === viewerId)?.id ?? null,
    incoming: requests.some((r) => r.requesterId === otherId),
    incomingRequestId: requests.find((r) => r.requesterId === otherId)?.id ?? null,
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
      await lockPair(tx, requesterId, recipientId);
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

/** What lists of people show. */
const personFields = {
  select: { id: true, displayName: true, city: true, state: true, photoFilename: true },
} as const;

/** Pending requests sent to an owner, oldest first. */
export function incomingRequests(prisma: PrismaClient, recipientId: number) {
  return prisma.connectionRequest.findMany({
    where: { recipientId },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: { id: true, createdAt: true, requester: personFields },
  });
}

export type AnswerResult = { ok: true; requesterName: string } | { ok: false };

/**
 * Approves a request sent to recipientId: creates one mutual connection and
 * revokes any request in the other direction, in one transaction (R1, D11).
 */
export async function approveRequest(
  prisma: PrismaClient,
  requestId: number,
  recipientId: number,
): Promise<AnswerResult> {
  try {
    return await prisma.$transaction(async (tx) => {
      const req = await tx.connectionRequest.findFirst({
        where: { id: requestId, recipientId },
        select: { requesterId: true, requester: { select: { displayName: true } } },
      });
      if (!req) return { ok: false } as const;
      await lockPair(tx, req.requesterId, recipientId);
      const { count } = await tx.connectionRequest.deleteMany({
        where: { id: requestId, recipientId },
      });
      if (count === 0) return { ok: false } as const;
      // The reverse request is no longer needed (D11).
      await tx.connectionRequest.deleteMany({
        where: { requesterId: recipientId, recipientId: req.requesterId },
      });
      if (!(await areConnected(tx, req.requesterId, recipientId))) {
        await connect(tx, req.requesterId, recipientId);
      }
      return { ok: true, requesterName: req.requester.displayName } as const;
    });
  } catch (err) {
    // A simultaneous approval of the reverse request already connected the pair.
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      return { ok: false };
    }
    throw err;
  }
}

/** Denies a request sent to recipientId. No connection; the requester may ask again. */
export async function denyRequest(
  prisma: PrismaClient,
  requestId: number,
  recipientId: number,
): Promise<AnswerResult> {
  const req = await prisma.connectionRequest.findFirst({
    where: { id: requestId, recipientId },
    select: { requester: { select: { displayName: true } } },
  });
  if (!req) return { ok: false };
  const { count } = await prisma.connectionRequest.deleteMany({
    where: { id: requestId, recipientId },
  });
  return count > 0 ? { ok: true, requesterName: req.requester.displayName } : { ok: false };
}

/** Withdraws a pending request; only its requester may (D11). */
export async function cancelRequest(
  prisma: PrismaClient,
  requestId: number,
  requesterId: number,
): Promise<{ ok: true; recipientId: number; recipientName: string } | { ok: false }> {
  const req = await prisma.connectionRequest.findFirst({
    where: { id: requestId, requesterId },
    select: { recipient: { select: { id: true, displayName: true } } },
  });
  if (!req) return { ok: false };
  const { count } = await prisma.connectionRequest.deleteMany({
    where: { id: requestId, requesterId },
  });
  return count > 0
    ? { ok: true, recipientId: req.recipient.id, recipientName: req.recipient.displayName }
    : { ok: false };
}

/** Ends a connection; either owner may (R1). Returns false if they were not connected. */
export async function disconnect(prisma: PrismaClient, a: number, b: number): Promise<boolean> {
  const { count } = await prisma.connection.deleteMany({ where: pairOf(a, b) });
  return count > 0;
}

/** Pending requests an owner has sent, oldest first. */
export function outgoingRequests(prisma: PrismaClient, requesterId: number) {
  return prisma.connectionRequest.findMany({
    where: { requesterId },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: { id: true, recipient: personFields },
  });
}

/** Ids of every owner connected to userId. */
export async function connectedIds(db: Db, userId: number): Promise<number[]> {
  const rows = await db.connection.findMany({
    where: { OR: [{ userAId: userId }, { userBId: userId }] },
    select: { userAId: true, userBId: true },
  });
  return rows.map((r) => (r.userAId === userId ? r.userBId : r.userAId));
}

/** An owner's connections, by name. */
export async function connectionsOf(prisma: PrismaClient, userId: number) {
  const ids = await connectedIds(prisma, userId);
  return prisma.user.findMany({
    where: { id: { in: ids } },
    orderBy: [{ displayName: 'asc' }, { id: 'asc' }],
    ...personFields,
  });
}
