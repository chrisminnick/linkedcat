import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Express } from 'express';
import helmet from 'helmet';
import type { PrismaClient } from './generated/prisma/client.js';
import { csrfProtection } from './auth/csrf.js';
import { loadCurrentUser, requireSignIn } from './auth/guard.js';
import { sessionMiddleware } from './auth/session.js';
import { adminRoutes } from './routes/admin.js';
import { homeRoutes } from './routes/home.js';
import { profileRoutes } from './routes/profile.js';
import { registerRoutes } from './routes/register.js';
import { signInRoutes } from './routes/sign-in.js';

export interface AppDependencies {
  prisma: PrismaClient;
}

const viewsDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'views');

export function createApp({ prisma }: AppDependencies): Express {
  const app = express();
  app.set('view engine', 'ejs');
  app.set('views', viewsDir);
  app.use(helmet());

  // Operational check; public and session-free.
  app.get('/health', (_req, res) => {
    res.type('html').send('<!doctype html><title>LinkedCat</title><h1>LinkedCat is running</h1>');
  });

  app.use(express.urlencoded({ extended: false, limit: '20kb' }));
  app.use(sessionMiddleware(prisma));
  app.use(csrfProtection);
  app.use(loadCurrentUser(prisma));

  // Public: sign-up, sign-in, sign-out (decision N1).
  app.use(registerRoutes(prisma));
  app.use(signInRoutes(prisma));

  // Everything below requires a signed-in owner.
  app.use(requireSignIn);
  app.use(homeRoutes());
  app.use(profileRoutes(prisma));
  app.use(adminRoutes(prisma));

  app.use((_req, res) => {
    res.status(404).render('error', {
      title: 'Page not found',
      message: 'We could not find that page.',
    });
  });

  return app;
}
