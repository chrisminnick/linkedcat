import type { RequestHandler } from 'express';
import { isAdmin } from '../accounts/roles.js';
import type { PrismaClient } from '../generated/prisma/client.js';

/** Puts the signed-in owner (or null) on res.locals.currentUser. */
export function loadCurrentUser(prisma: PrismaClient): RequestHandler {
  return async (req, res, next) => {
    const userId = req.session.userId;
    const user = userId ? await prisma.user.findUnique({ where: { id: userId } }) : null;
    if (userId && !user) delete req.session.userId;
    res.locals.currentUser = user;
    res.locals.incomingRequestCount = user
      ? await prisma.connectionRequest.count({ where: { recipientId: user.id } })
      : 0;
    next();
  };
}

/** Decision N1: everything after this middleware requires a signed-in owner. */
export const requireSignIn: RequestHandler = (req, res, next) => {
  if (res.locals.currentUser) return next();
  res.redirect(303, `/sign-in?next=${encodeURIComponent(req.originalUrl)}`);
};

/** Sign-in and sign-up pages send owners who are already signed in home. */
export const redirectIfSignedIn: RequestHandler = (_req, res, next) => {
  if (res.locals.currentUser) return res.redirect(303, '/');
  next();
};

/** Only same-site paths are allowed as a post-sign-in destination. */
export function safeNextPath(value: unknown): string {
  if (typeof value !== 'string') return '/';
  if (!value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) return '/';
  for (const ch of value) {
    if (ch === '\\' || ch.charCodeAt(0) < 0x20) return '/';
  }
  return value;
}

/** Admin-only routes (decision D8). Assumes requireSignIn ran first. */
export const requireAdmin: RequestHandler = (_req, res, next) => {
  if (isAdmin(res.locals.currentUser as { role: string } | null)) return next();
  res.status(403).render('error', { title: 'Forbidden', message: 'Only admins can do that.' });
};
