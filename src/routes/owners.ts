import { Router } from 'express';
import type { PrismaClient, User } from '../generated/prisma/client.js';
import { formatLocation } from '../profiles/format.js';
import { catsOf } from '../profiles/profile.js';
import { parseId } from './params.js';

export function ownerRoutes(prisma: PrismaClient): Router {
  const router = Router();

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
