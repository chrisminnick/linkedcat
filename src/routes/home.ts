import { Router, type Response } from 'express';
import type { PrismaClient, User } from '../generated/prisma/client.js';
import { incomingRequests } from '../connections/connections.js';
import { newestListing, topCategories } from '../listings/browse.js';
import {
  deleteUpdate,
  editUpdate,
  feedFor,
  findUpdate,
  publishUpdate,
  STATUS_PENDING,
} from '../updates/updates.js';
import { pageNumber, parseId } from './params.js';

/** The signed-in home page: compose box, feed, requests and listings. */
export function homeRoutes(prisma: PrismaClient): Router {
  const router = Router();

  async function renderHome(
    res: Response,
    opts: { status?: number; error?: string; draft?: string; page?: number } = {},
  ) {
    const me = res.locals.currentUser as User;
    const page = opts.page ?? 1;
    const [feed, requests, categories, listing] = await Promise.all([
      feedFor(prisma, me.id, page),
      incomingRequests(prisma, me.id),
      topCategories(prisma),
      newestListing(prisma),
    ]);
    res.status(opts.status ?? 200).render('home', {
      updates: feed.updates,
      page,
      hasNext: feed.hasNext,
      error: opts.error ?? null,
      draft: opts.draft ?? '',
      requests,
      categories,
      listing,
    });
  }

  router.get('/', (req, res) => renderHome(res, { page: pageNumber(req.query.page) }));

  router.post('/updates', async (req, res) => {
    const raw = (req.body as Record<string, unknown> | undefined)?.text;
    const text = typeof raw === 'string' ? raw : '';
    const result = await publishUpdate(prisma, (res.locals.currentUser as User).id, text);
    if (!result.ok) return renderHome(res, { status: 400, error: result.error, draft: text });
    req.session.flash =
      result.status === STATUS_PENDING
        ? 'Your update is waiting for review before others can see it.'
        : 'Your update has been posted.';
    res.redirect(303, '/');
  });

  const notFound = (res: Response) =>
    res.status(404).render('error', { title: 'Update not found', message: 'No such update.' });
  const forbidden = (res: Response) =>
    res.status(403).render('error', {
      title: 'Forbidden',
      message: 'You can only change your own updates.',
    });

  router.get('/updates/:id/edit', async (req, res) => {
    const id = parseId(req.params.id);
    const update = id ? await findUpdate(prisma, id) : null;
    if (!update) return notFound(res);
    if (update.authorId !== (res.locals.currentUser as User).id) return forbidden(res);
    res.render('update-edit', { update, draft: update.text, error: null });
  });

  router.post('/updates/:id/edit', async (req, res) => {
    const id = parseId(req.params.id);
    if (!id) return notFound(res);
    const raw = (req.body as Record<string, unknown> | undefined)?.text;
    const text = typeof raw === 'string' ? raw : '';
    const result = await editUpdate(prisma, id, (res.locals.currentUser as User).id, text);
    if (!result.ok) {
      if (result.reason === 'invalid') {
        res.status(400).render('update-edit', { update: { id }, draft: text, error: result.error });
        return;
      }
      return result.reason === 'forbidden' ? forbidden(res) : notFound(res);
    }
    req.session.flash =
      result.status === STATUS_PENDING
        ? 'Your update is waiting for review before others can see it.'
        : 'Your update has been saved.';
    res.redirect(303, '/');
  });

  router.post('/updates/:id/delete', async (req, res) => {
    const id = parseId(req.params.id);
    const result = id
      ? await deleteUpdate(prisma, id, (res.locals.currentUser as User).id)
      : ({ ok: false, reason: 'not-found' } as const);
    if (!result.ok) return result.reason === 'forbidden' ? forbidden(res) : notFound(res);
    req.session.flash = 'Your update has been deleted.';
    res.redirect(303, '/');
  });

  return router;
}
