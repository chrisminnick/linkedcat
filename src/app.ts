import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type ErrorRequestHandler, type Express } from 'express';
import helmet from 'helmet';
import type { PrismaClient } from './generated/prisma/client.js';
import { inviteCode as configuredInviteCode, isProduction } from './config.js';
import { assetUrl, serveAssets } from './assets.js';
import { timeAgo } from './format-time.js';
import { shortLocation } from './profiles/format.js';
import { csrfProtection } from './auth/csrf.js';
import { PostgresPhotoStore, type PhotoStore } from './profiles/photo-store.js';
import { parsePhotoUpload } from './profiles/photo-upload.js';
import { loadCurrentUser, requireSignIn } from './auth/guard.js';
import { saveFlashBeforeRedirect } from './auth/save-flash.js';
import { sessionMiddleware } from './auth/session.js';
import { rejectNul } from './reject-nul.js';
import { adminRoutes } from './routes/admin.js';
import { directoryRoutes } from './routes/directory.js';
import { connectionRoutes } from './routes/connections.js';
import { homeRoutes } from './routes/home.js';
import { listingRoutes } from './routes/listings.js';
import { ownerRoutes } from './routes/owners.js';
import { profileRoutes } from './routes/profile.js';
import { registerRoutes } from './routes/register.js';
import { signInRoutes } from './routes/sign-in.js';

export interface AppDependencies {
  prisma: PrismaClient;
  /** Where profile photos are kept; defaults to the database. */
  photos?: PhotoStore;
  /** Needed to sign up; null lets anyone. Defaults to INVITE_CODE. */
  inviteCode?: string | null;
}

const viewsDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'views');

export function createApp({
  prisma,
  photos = new PostgresPhotoStore(prisma),
  inviteCode = configuredInviteCode(),
}: AppDependencies): Express {
  const app = express();
  app.set('view engine', 'ejs');
  app.set('views', viewsDir);
  // The host's proxy handles HTTPS. Without this, secure session cookies are never sent.
  if (isProduction()) app.set('trust proxy', 1);
  app.locals.asset = assetUrl;
  app.locals.timeAgo = timeAgo;
  app.locals.shortLocation = shortLocation;
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          fontSrc: ["'self'"],
          styleSrc: ["'self'"],
          // Local development has no HTTPS for the browser to upgrade to.
          upgradeInsecureRequests: isProduction() ? [] : null,
        },
      },
    }),
  );

  // Operational check; public and session-free.
  app.get('/health', (_req, res) => {
    res.type('html').send('<!doctype html><title>LinkedCat</title><h1>LinkedCat is running</h1>');
  });

  // Styles, fonts and pictures; public and session-free.
  app.use('/assets', serveAssets());

  app.use(express.urlencoded({ extended: false, limit: '64kb' }));
  app.use(sessionMiddleware(prisma));
  app.use(saveFlashBeforeRedirect);
  // The photo form is multipart; parse it first so the CSRF check can read its token.
  app.post('/profile/photo', parsePhotoUpload);
  app.use(csrfProtection);
  app.use(loadCurrentUser(prisma));
  app.use(rejectNul);
  app.use((req, res, next) => {
    res.locals.path = req.path;
    res.locals.flash = req.session.flash ?? null;
    delete req.session.flash;
    next();
  });

  // Public: sign-up, sign-in, sign-out (decision N1).
  app.use(registerRoutes(prisma, inviteCode));
  app.use(signInRoutes(prisma));

  // Everything below requires a signed-in owner.
  app.use(requireSignIn);
  app.use(homeRoutes(prisma));
  app.use(profileRoutes(prisma, photos));
  app.use(ownerRoutes(prisma));
  app.use(directoryRoutes(prisma));
  app.use(connectionRoutes(prisma));
  app.use(listingRoutes(prisma));
  app.use(adminRoutes(prisma));

  app.use((_req, res) => {
    res.status(404).render('error', {
      title: 'Page not found',
      message: 'We could not find that page.',
    });
  });

  const errorHandler: ErrorRequestHandler = (err: unknown, _req, res, next) => {
    if (res.headersSent) return next(err);
    const status = (err as { status?: number }).status;
    if (status === 413) {
      res.status(413).render('error', {
        title: 'Too large',
        message: 'That was too much to send at once. Shorten it and try again.',
      });
      return;
    }
    console.error(err);
    res.status(500).render('error', {
      title: 'Something went wrong',
      message: 'Please try again. If it keeps happening, let an admin know.',
    });
  };
  app.use(errorHandler);

  return app;
}
