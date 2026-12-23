import { Router, type Response } from 'express';
import type { PrismaClient, User } from '../generated/prisma/client.js';
import { ownUpdates, publishUpdate, STATUS_PENDING } from '../updates/updates.js';

/** The signed-in home page: compose box and feed. */
export function homeRoutes(prisma: PrismaClient): Router {
  const router = Router();

  async function renderHome(
    res: Response,
    opts: { status?: number; error?: string; draft?: string } = {},
  ) {
    const me = res.locals.currentUser as User;
    res.status(opts.status ?? 200).render('home', {
      updates: await ownUpdates(prisma, me.id),
      error: opts.error ?? null,
      draft: opts.draft ?? '',
    });
  }

  router.get('/', (_req, res) => renderHome(res));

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

  return router;
}
