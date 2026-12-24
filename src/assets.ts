import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { Router } from 'express';
import { isProduction } from './config.js';

const publicDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const versions = new Map<string, string>();

/** The address of a file in public/, with a version that changes when the file does. */
export function assetUrl(name: string): string {
  let version = isProduction() ? versions.get(name) : undefined;
  if (!version) {
    const bytes = readFileSync(path.join(publicDir, name));
    version = createHash('sha256').update(bytes).digest('hex').slice(0, 10);
    versions.set(name, version);
  }
  return `/assets/${name}?v=${version}`;
}

/** Serves public/. Versioned addresses may be cached for good. */
export function serveAssets(): Router {
  const router = Router();
  const files = express.static(publicDir, {
    index: false,
    redirect: false,
    setHeaders: (res) => {
      const versioned = (res as express.Response).req.query.v !== undefined;
      res.setHeader(
        'Cache-Control',
        versioned ? 'public, max-age=31536000, immutable' : 'public, max-age=3600',
      );
    },
  });
  router.use(files, (_req, res) => {
    res.status(404).type('text').send('Not found');
  });
  return router;
}
