import { Router, type Response } from 'express';
import type { PrismaClient, User } from '../generated/prisma/client.js';
import { addCat, catsOf, removeCat, updateProfile } from '../profiles/profile.js';
import { US_STATES } from '../profiles/us-states.js';
import type { ProfileErrors, ProfileInput } from '../profiles/validation.js';

function field(body: unknown, name: string): string {
  const value = (body as Record<string, unknown> | undefined)?.[name];
  return typeof value === 'string' ? value : '';
}

const currentUser = (res: Response) => res.locals.currentUser as User;

export function profileRoutes(prisma: PrismaClient): Router {
  const router = Router();

  async function renderEdit(
    res: Response,
    status: number,
    opts: {
      values?: ProfileInput;
      errors?: ProfileErrors;
      catError?: string;
      catName?: string;
      notice?: string;
    } = {},
  ) {
    const user = currentUser(res);
    res.status(status).render('profile-edit', {
      states: US_STATES,
      values: opts.values ?? {
        displayName: user.displayName,
        state: user.state ?? '',
        city: user.city ?? '',
      },
      errors: opts.errors ?? {},
      cats: await catsOf(prisma, user.id),
      catError: opts.catError ?? null,
      catName: opts.catName ?? '',
      notice: opts.notice ?? null,
    });
  }

  router.get('/profile/edit', async (req, res) => {
    const notice =
      req.query.saved === '1'
        ? 'Your profile has been saved.'
        : req.query.cats === '1'
          ? 'Your cats have been updated.'
          : undefined;
    await renderEdit(res, 200, { notice });
  });

  router.post('/profile/edit', async (req, res) => {
    const values = {
      displayName: field(req.body, 'displayName'),
      state: field(req.body, 'state'),
      city: field(req.body, 'city'),
    };
    const result = await updateProfile(prisma, currentUser(res).id, values);
    if (!result.ok) return renderEdit(res, 400, { values, errors: result.errors });
    res.redirect(303, '/profile/edit?saved=1');
  });

  router.post('/profile/cats', async (req, res) => {
    const name = field(req.body, 'name');
    const result = await addCat(prisma, currentUser(res).id, name);
    if (!result.ok) return renderEdit(res, 400, { catError: result.error, catName: name });
    res.redirect(303, '/profile/edit?cats=1');
  });

  router.post('/profile/cats/:id/delete', async (req, res) => {
    const catId = Number.parseInt(req.params.id, 10);
    const removed =
      Number.isSafeInteger(catId) && (await removeCat(prisma, currentUser(res).id, catId));
    if (!removed) {
      res
        .status(404)
        .render('error', { title: 'Cat not found', message: 'No such cat on your profile.' });
      return;
    }
    res.redirect(303, '/profile/edit?cats=1');
  });

  return router;
}
