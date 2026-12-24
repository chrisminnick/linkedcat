import { Router, type Request, type Response } from 'express';
import type { PrismaClient } from '../generated/prisma/client.js';
import { promoteToAdmin } from '../accounts/admin.js';
import {
  addCategory,
  categoryTree,
  deleteCategory,
  renameCategory,
  type CategoryChange,
} from '../listings/categories.js';
import { requireAdmin } from '../auth/guard.js';
import { moderate, moderationQueue, pendingCount } from '../moderation/queue.js';
import { pageNumber, parseId } from './params.js';

export const PAGE_SIZE = 20;

export function adminRoutes(prisma: PrismaClient): Router {
  const router = Router();
  router.use('/admin', requireAdmin, async (_req, res, next) => {
    res.locals.moderationCount = await pendingCount(prisma);
    next();
  });

  router.get('/admin/owners', async (req, res) => {
    const page = pageNumber(req.query.page);
    const [owners, total] = await Promise.all([
      prisma.user.findMany({
        orderBy: [{ displayName: 'asc' }, { id: 'asc' }],
        skip: (page - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
        select: { id: true, displayName: true, email: true, role: true },
      }),
      prisma.user.count(),
    ]);
    const promotedId = pageNumber(req.query.promoted);
    const promoted = req.query.promoted
      ? await prisma.user.findUnique({ where: { id: promotedId }, select: { displayName: true } })
      : null;
    res.render('admin-owners', {
      owners,
      page,
      hasNext: page * PAGE_SIZE < total,
      notice: promoted ? `${promoted.displayName} is now an admin.` : null,
    });
  });

  router.post('/admin/owners/:id/promote', async (req, res) => {
    const id = parseId(req.params.id);
    const result = id ? await promoteToAdmin(prisma, id) : 'not-found';
    if (result === 'not-found') {
      res.status(404).render('error', { title: 'Owner not found', message: 'No such owner.' });
      return;
    }
    res.redirect(303, `/admin/owners?promoted=${id}`);
  });

  const CATEGORIES = '/admin/categories';

  async function renderCategories(res: Response, status = 200, error: string | null = null) {
    res.status(status).render('admin-categories', { tree: await categoryTree(prisma), error });
  }

  function respond(
    req: Request,
    res: Response,
    result: CategoryChange,
    done: (name: string) => string,
  ) {
    if (result.ok) {
      req.session.flash = done(result.name);
      return res.redirect(303, CATEGORIES);
    }
    if (result.reason === 'not-found') {
      return res.status(404).render('error', {
        title: 'Category not found',
        message: 'No such category.',
      });
    }
    return renderCategories(res, 400, result.error);
  }

  const bodyField = (req: Request, name: string) => {
    const value = (req.body as Record<string, unknown> | undefined)?.[name];
    return typeof value === 'string' ? value : '';
  };

  router.get(CATEGORIES, (_req, res) => renderCategories(res));

  router.post(CATEGORIES, async (req, res) => {
    const rawParent = bodyField(req, 'parentId');
    const parentId = rawParent ? parseId(rawParent) : null;
    if (rawParent && parentId === null) {
      return respond(req, res, { ok: false, reason: 'not-found' }, () => '');
    }
    const result = await addCategory(prisma, bodyField(req, 'name'), parentId);
    return respond(req, res, result, (name) => `Added “${name}”.`);
  });

  router.post(`${CATEGORIES}/:id/rename`, async (req, res) => {
    const id = parseId(req.params.id);
    const result = id
      ? await renameCategory(prisma, id, bodyField(req, 'name'))
      : ({ ok: false, reason: 'not-found' } as const);
    return respond(req, res, result, (name) => `Renamed to “${name}”.`);
  });

  router.post(`${CATEGORIES}/:id/delete`, async (req, res) => {
    const id = parseId(req.params.id);
    const result = id
      ? await deleteCategory(prisma, id)
      : ({ ok: false, reason: 'not-found' } as const);
    return respond(req, res, result, (name) => `Deleted “${name}”.`);
  });

  const MODERATION = '/admin/moderation';

  router.get(MODERATION, async (_req, res) => {
    res.render('admin-moderation', await moderationQueue(prisma));
  });

  router.post(`${MODERATION}/:kind/:id/:action`, async (req, res) => {
    const { kind, action } = req.params;
    const id = parseId(req.params.id);
    const known =
      (kind === 'updates' || kind === 'listings') && (action === 'approve' || action === 'reject');
    if (!known || !id || !(await moderate(prisma, kind, id, action))) {
      return res.status(404).render('error', {
        title: 'Not in the queue',
        message: 'That item is not waiting for review. It may already have been handled.',
      });
    }
    req.session.flash =
      action === 'approve' ? 'Approved. It is now visible.' : 'Rejected and deleted.';
    res.redirect(303, MODERATION);
  });

  return router;
}
