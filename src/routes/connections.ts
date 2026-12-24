import { Router } from 'express';
import type { PrismaClient, User } from '../generated/prisma/client.js';
import { safeNextPath } from '../auth/guard.js';
import {
  approveRequest,
  cancelRequest,
  connectionsOf,
  denyRequest,
  incomingRequests,
  outgoingRequests,
} from '../connections/connections.js';
import { formatLocation } from '../profiles/format.js';
import { parseId } from './params.js';

const REQUESTS_PAGE = '/connections/requests';

export function connectionRoutes(prisma: PrismaClient): Router {
  const router = Router();

  router.get('/connections', async (_req, res) => {
    const me = res.locals.currentUser as User;
    const connections = await connectionsOf(prisma, me.id);
    res.render('connections', {
      connections: connections.map((c) => ({ ...c, location: formatLocation(c.city, c.state) })),
    });
  });

  router.get(REQUESTS_PAGE, async (_req, res) => {
    const me = res.locals.currentUser as User;
    res.render('connection-requests', {
      incoming: await incomingRequests(prisma, me.id),
      outgoing: await outgoingRequests(prisma, me.id),
    });
  });

  for (const answer of ['approve', 'deny'] as const) {
    router.post(`${REQUESTS_PAGE}/:id/${answer}`, async (req, res) => {
      const me = res.locals.currentUser as User;
      const id = parseId(req.params.id);
      const result = id
        ? await (answer === 'approve' ? approveRequest : denyRequest)(prisma, id, me.id)
        : ({ ok: false } as const);
      if (!result.ok) {
        res.status(404).render('error', {
          title: 'Request not found',
          message: 'This request is no longer waiting for you.',
        });
        return;
      }
      req.session.flash =
        answer === 'approve'
          ? `You are now connected with ${result.requesterName}.`
          : `You declined the request from ${result.requesterName}.`;
      const returnTo = (req.body as Record<string, unknown> | undefined)?.returnTo;
      const destination = safeNextPath(returnTo);
      // safeNextPath also returns / for anything it refuses.
      const refused = destination === '/' && returnTo !== '/';
      res.redirect(303, refused ? REQUESTS_PAGE : destination);
    });
  }

  router.post(`${REQUESTS_PAGE}/:id/cancel`, async (req, res) => {
    const me = res.locals.currentUser as User;
    const id = parseId(req.params.id);
    const result = id ? await cancelRequest(prisma, id, me.id) : ({ ok: false } as const);
    if (!result.ok) {
      res.status(404).render('error', {
        title: 'Request not found',
        message: 'This request is no longer pending.',
      });
      return;
    }
    req.session.flash = `You cancelled your connection request to ${result.recipientName}.`;
    res.redirect(303, `/owners/${result.recipientId}`);
  });

  return router;
}
