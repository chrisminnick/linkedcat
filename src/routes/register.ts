import { Router } from 'express';
import type { PrismaClient } from '../generated/prisma/client.js';
import { registerOwner } from '../accounts/registration.js';
import { redirectIfSignedIn } from '../auth/guard.js';

function field(body: unknown, name: string): string {
  const value = (body as Record<string, unknown> | undefined)?.[name];
  return typeof value === 'string' ? value : '';
}

export function registerRoutes(prisma: PrismaClient): Router {
  const router = Router();

  router.get('/register', redirectIfSignedIn, (_req, res) => {
    res.render('register', { values: { email: '', displayName: '' }, errors: {} });
  });

  router.post('/register', redirectIfSignedIn, async (req, res) => {
    const input = {
      email: field(req.body, 'email'),
      password: field(req.body, 'password'),
      displayName: field(req.body, 'displayName'),
    };
    const result = await registerOwner(prisma, input);
    if (!result.ok) {
      res.status(400).render('register', {
        values: { email: input.email, displayName: input.displayName },
        errors: result.errors,
      });
      return;
    }
    res.status(201).render('registered', { displayName: result.user.displayName });
  });

  return router;
}
