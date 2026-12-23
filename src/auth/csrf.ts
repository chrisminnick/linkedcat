import { randomBytes, timingSafeEqual } from 'node:crypto';
import type { RequestHandler } from 'express';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export function newCsrfToken(): string {
  return randomBytes(32).toString('base64url');
}

function tokensMatch(expected: string, given: unknown): boolean {
  if (typeof given !== 'string') return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(given);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Synchronizer-token CSRF protection. Every session gets a token, which views
 * render as a hidden `_csrf` field; every state-changing request must echo it.
 */
export const csrfProtection: RequestHandler = (req, res, next) => {
  req.session.csrfToken ??= newCsrfToken();
  res.locals.csrfToken = req.session.csrfToken;
  if (SAFE_METHODS.has(req.method)) return next();

  const given = (req.body as Record<string, unknown> | undefined)?._csrf;
  if (!tokensMatch(req.session.csrfToken, given)) {
    res.status(403).render('error', {
      title: 'Request refused',
      message:
        'This form has expired or was not sent from LinkedCat. Go back, reload and try again.',
    });
    return;
  }
  next();
};
