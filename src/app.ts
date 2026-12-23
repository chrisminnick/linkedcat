import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Express } from 'express';
import helmet from 'helmet';
import type { PrismaClient } from './generated/prisma/client.js';
import { uploadDir as defaultUploadDir } from './config.js';
import { csrfProtection } from './auth/csrf.js';
import { parsePhotoUpload } from './profiles/photo-upload.js';
import { loadCurrentUser, requireSignIn } from './auth/guard.js';
import { sessionMiddleware } from './auth/session.js';
import { adminRoutes } from './routes/admin.js';
import { directoryRoutes } from './routes/directory.js';
import { connectionRoutes } from './routes/connections.js';
import { homeRoutes } from './routes/home.js';
import { ownerRoutes } from './routes/owners.js';
import { profileRoutes } from './routes/profile.js';
import { registerRoutes } from './routes/register.js';
import { signInRoutes } from './routes/sign-in.js';

export interface AppDependencies {
  prisma: PrismaClient;
  /** Folder for uploaded photos; defaults to UPLOAD_DIR or ./uploads. */
  uploadDir?: string;
}

const viewsDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'views');

export function createApp({ prisma, uploadDir = defaultUploadDir() }: AppDependencies): Express {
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
  // The photo form is multipart; parse it first so the CSRF check can read its token.
  app.post('/profile/photo', parsePhotoUpload);
  app.use(csrfProtection);
  app.use(loadCurrentUser(prisma));
  app.use((req, res, next) => {
    res.locals.flash = req.session.flash ?? null;
    delete req.session.flash;
    next();
  });

  // Public: sign-up, sign-in, sign-out (decision N1).
  app.use(registerRoutes(prisma));
  app.use(signInRoutes(prisma));

  // Everything below requires a signed-in owner.
  app.use(requireSignIn);
  app.use(homeRoutes());
  app.use(profileRoutes(prisma, uploadDir));
  app.use(ownerRoutes(prisma));
  app.use(directoryRoutes(prisma));
  app.use(connectionRoutes(prisma));
  app.use(adminRoutes(prisma));

  app.use((_req, res) => {
    res.status(404).render('error', {
      title: 'Page not found',
      message: 'We could not find that page.',
    });
  });

  return app;
}
