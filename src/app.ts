import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Express } from 'express';
import type { PrismaClient } from './generated/prisma/client.js';
import { registerRoutes } from './routes/register.js';

export interface AppDependencies {
  prisma: PrismaClient;
}

const viewsDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'views');

export function createApp({ prisma }: AppDependencies): Express {
  const app = express();
  app.set('view engine', 'ejs');
  app.set('views', viewsDir);
  app.use(express.urlencoded({ extended: false, limit: '20kb' }));

  app.get('/health', (_req, res) => {
    res.type('html').send('<!doctype html><title>LinkedCat</title><h1>LinkedCat is running</h1>');
  });

  app.use(registerRoutes(prisma));

  return app;
}
