import { Router } from 'express';
import type { PrismaClient, User } from '../generated/prisma/client.js';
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

  router.get('/owners/:id', async (req, res) => {
    const id = parseId(req.params.id);
    const owner = id
      ? await prisma.user.findUnique({
          where: { id },
          select: { id: true, displayName: true, city: true, state: true, photoFilename: true },
        })
      : null;
    if (!owner) {
      res.status(404).render('error', {
        title: 'Owner not found',
        message: 'We could not find that owner.',
      });
      return;
    }
    res.render('owner', {
      owner,
      location: formatLocation(owner.city, owner.state),
      cats: await catsOf(prisma, owner.id),
      isSelf: owner.id === (res.locals.currentUser as User).id,
    });
  });

  return router;
}
