import { Router } from 'express';
import type { PrismaClient } from '../generated/prisma/client.js';
import { promoteToAdmin } from '../accounts/admin.js';
import { requireAdmin } from '../auth/guard.js';
import { parseId } from './params.js';

export const PAGE_SIZE = 20;

function pageNumber(value: unknown): number {
  const n = typeof value === 'string' ? Number.parseInt(value, 10) : 1;
  return Number.isFinite(n) && n > 0 ? n : 1;
}

export function adminRoutes(prisma: PrismaClient): Router {
  const router = Router();
  router.use('/admin', requireAdmin);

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

  return router;
}
