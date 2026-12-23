import { Router, type Response } from 'express';
import type { PrismaClient, User } from '../generated/prisma/client.js';
import {
  disconnect,
  relationship,
  sendRequest,
  SEND_REQUEST_ERRORS,
} from '../connections/connections.js';
import { formatLocation } from '../profiles/format.js';
import { catsOf } from '../profiles/profile.js';
import { SEARCH_MAX_LENGTH, searchOwners } from '../profiles/search.js';
import { pageNumber, parseId } from './params.js';

export function ownerRoutes(prisma: PrismaClient): Router {
  const router = Router();

  // Registered before /owners/:id so "search" is not read as an id.
  router.get('/owners/search', async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const page = pageNumber(req.query.page);
    if (q.length > SEARCH_MAX_LENGTH) {
      res.status(400).render('owner-search', {
        q,
        page,
        results: null,
        hasNext: false,
        error: `Search must be ${SEARCH_MAX_LENGTH} characters or fewer.`,
      });
      return;
    }
    const found = q ? await searchOwners(prisma, q, page) : null;
    res.render('owner-search', {
      q,
      page,
      results:
        found?.owners.map((o) => ({ ...o, location: formatLocation(o.city, o.state) })) ?? null,
      hasNext: found?.hasNext ?? false,
      error: null,
    });
  });

  function ownerNotFound(res: Response) {
    res.status(404).render('error', {
      title: 'Owner not found',
      message: 'We could not find that owner.',
    });
  }

  async function renderOwner(
    res: Response,
    id: number | null,
    opts: { status?: number; notice?: string | null; error?: string | null } = {},
  ) {
    const owner = id
      ? await prisma.user.findUnique({
          where: { id },
          select: { id: true, displayName: true, city: true, state: true, photoFilename: true },
        })
      : null;
    if (!owner) return ownerNotFound(res);
    const viewer = res.locals.currentUser as User;
    res.status(opts.status ?? 200).render('owner', {
      owner,
      location: formatLocation(owner.city, owner.state),
      cats: await catsOf(prisma, owner.id),
      isSelf: owner.id === viewer.id,
      relation: await relationship(prisma, viewer.id, owner.id),
      notice: opts.notice ?? null,
      error: opts.error ?? null,
    });
  }

  router.get('/owners/:id', async (req, res) => {
    const notice = req.query.requested === '1' ? 'Your connection request has been sent.' : null;
    await renderOwner(res, parseId(req.params.id), { notice });
  });

  router.post('/owners/:id/connect', async (req, res) => {
    const id = parseId(req.params.id);
    if (!id) return ownerNotFound(res);
    const result = await sendRequest(prisma, (res.locals.currentUser as User).id, id);
    if (result.ok) return res.redirect(303, `/owners/${id}?requested=1`);
    if (result.reason === 'not-found') return ownerNotFound(res);
    const error =
      result.reason === 'self'
        ? SEND_REQUEST_ERRORS.self()
        : SEND_REQUEST_ERRORS[result.reason](result.recipientName);
    await renderOwner(res, id, { status: 400, error });
  });

  router.post('/owners/:id/disconnect', async (req, res) => {
    const id = parseId(req.params.id);
    const other = id
      ? await prisma.user.findUnique({ where: { id }, select: { id: true, displayName: true } })
      : null;
    if (!other) return ownerNotFound(res);
    const me = res.locals.currentUser as User;
    if (!(await disconnect(prisma, me.id, other.id))) {
      await renderOwner(res, other.id, {
        status: 400,
        error: `You are not connected with ${other.displayName}.`,
      });
      return;
    }
    req.session.flash = `You are no longer connected with ${other.displayName}.`;
    res.redirect(303, `/owners/${other.id}`);
  });

  return router;
}
