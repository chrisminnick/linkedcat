import { Router } from 'express';
import type { PrismaClient } from '../generated/prisma/client.js';
import { authenticate } from '../auth/authenticate.js';
import { newCsrfToken } from '../auth/csrf.js';
import { redirectIfSignedIn, safeNextPath } from '../auth/guard.js';
import { SESSION_COOKIE } from '../auth/session.js';

export const SIGN_IN_ERROR = 'Email or password is incorrect.';

function field(body: unknown, name: string): string {
  const value = (body as Record<string, unknown> | undefined)?.[name];
  return typeof value === 'string' ? value : '';
}

export function signInRoutes(prisma: PrismaClient): Router {
  const router = Router();

  router.get('/sign-in', redirectIfSignedIn, (req, res) => {
    res.render('sign-in', { email: '', next: safeNextPath(req.query.next), error: null });
  });

  router.post('/sign-in', redirectIfSignedIn, async (req, res, next) => {
    const email = field(req.body, 'email');
    const destination = safeNextPath(field(req.body, 'next'));
    const user = await authenticate(prisma, email, field(req.body, 'password'));
    if (!user) {
      res.status(401).render('sign-in', { email, next: destination, error: SIGN_IN_ERROR });
      return;
    }
    // A fresh session id on sign-in prevents session fixation.
    req.session.regenerate((err) => {
      if (err) return next(err);
      req.session.userId = user.id;
      req.session.csrfToken = newCsrfToken();
      req.session.save((saveErr) => {
        if (saveErr) return next(saveErr);
        res.redirect(303, destination);
      });
    });
  });

  router.post('/sign-out', (req, res, next) => {
    req.session.destroy((err) => {
      if (err) return next(err);
      res.clearCookie(SESSION_COOKIE);
      res.redirect(303, '/sign-in');
    });
  });

  return router;
}
