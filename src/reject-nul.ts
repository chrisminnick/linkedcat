import type { RequestHandler } from 'express';

/** Refuses requests containing a NUL character, which Postgres text cannot hold. */
export const rejectNul: RequestHandler = (req, res, next) => {
  const fields = Object.values((req.body ?? {}) as Record<string, unknown>).flat();
  const inBody = fields.some((v) => typeof v === 'string' && v.includes('\0'));
  if (!inBody && !req.originalUrl.includes('%00')) return next();
  res.status(400).render('error', {
    title: 'Request refused',
    message: 'That contains a character we cannot accept. Remove it and try again.',
  });
};
