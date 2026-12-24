import { Router } from 'express';
import type { PrismaClient } from '../generated/prisma/client.js';
import { inviteCodeError } from '../accounts/invite.js';
import { registerOwner } from '../accounts/registration.js';
import { redirectIfSignedIn } from '../auth/guard.js';

function field(body: unknown, name: string): string {
  const value = (body as Record<string, unknown> | undefined)?.[name];
  return typeof value === 'string' ? value : '';
}

export function registerRoutes(prisma: PrismaClient, expectedInvite: string | null): Router {
  const router = Router();
  const inviteRequired = expectedInvite !== null;

  router.get('/register', redirectIfSignedIn, (_req, res) => {
    res.render('register', {
      values: { email: '', displayName: '', inviteCode: '' },
      errors: {},
      inviteRequired,
    });
  });

  router.post('/register', redirectIfSignedIn, async (req, res) => {
    const input = {
      email: field(req.body, 'email'),
      password: field(req.body, 'password'),
      displayName: field(req.body, 'displayName'),
    };
    const inviteCode = field(req.body, 'inviteCode').trim();
    // Checked first, so the form does not reveal which emails have accounts.
    const inviteError = inviteCodeError(expectedInvite, inviteCode);
    const result = inviteError
      ? { ok: false as const, errors: { inviteCode: [inviteError] } }
      : await registerOwner(prisma, input);
    if (!result.ok) {
      res.status(400).render('register', {
        values: { email: input.email, displayName: input.displayName, inviteCode },
        errors: result.errors,
        inviteRequired,
      });
      return;
    }
    res.status(201).render('registered', { displayName: result.user.displayName });
  });

  return router;
}
