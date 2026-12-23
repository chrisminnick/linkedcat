import session from 'express-session';
import type { RequestHandler } from 'express';
import type { PrismaClient } from '../generated/prisma/client.js';
import { isProduction, sessionSecret } from '../config.js';
import { PrismaSessionStore } from './session-store.js';
import './session-types.js';

export const SESSION_COOKIE = 'lc.sid';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function sessionMiddleware(prisma: PrismaClient): RequestHandler {
  return session({
    name: SESSION_COOKIE,
    secret: sessionSecret(),
    store: new PrismaSessionStore(prisma),
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      secure: isProduction(),
      maxAge: SESSION_TTL_MS,
    },
  });
}
