import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { createPrismaClient } from '../../src/db.js';

const prisma = createPrismaClient();
const app = createApp({ prisma });
afterAll(() => prisma.$disconnect());

describe('site assets', () => {
  it('serves every asset the sign-in page uses, without signing in or starting a session', async () => {
    const page = await request(app).get('/sign-in');
    const urls = [...page.text.matchAll(/(?:href|src)="(\/assets\/[^"]+)"/g)].map(
      (m) => m[1] ?? '',
    );
    expect(urls.some((u) => u.startsWith('/assets/site.css?v='))).toBe(true);
    for (const url of urls) {
      const res = await request(app).get(url);
      expect(res.status, url).toBe(200);
      expect(res.headers['set-cookie']).toBeUndefined();
      expect(res.headers['cache-control']).toBe('public, max-age=31536000, immutable');
    }
  });

  it('serves the fonts named in the stylesheet', async () => {
    const css = (await request(app).get('/assets/site.css')).text;
    const fonts = [...css.matchAll(/url\('([^']+)'\)/g)].map((m) => m[1] ?? '');
    expect(fonts.length).toBeGreaterThan(0);
    for (const font of fonts) expect((await request(app).get(font)).status, font).toBe(200);
  });

  it.each(['/assets/nope.css', '/assets/', '/assets/%ff', '/assets/..%2fpackage.json'])(
    'answers %s with not found instead of sign-in',
    async (url) => {
      expect((await request(app).get(url)).status).toBe(404);
    },
  );
});
