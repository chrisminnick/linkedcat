import request from 'supertest';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app.js';
import { createPrismaClient } from '../../src/db.js';
import { registerOwnerViaForm, TOM } from '../helpers/owners.js';
import { resetDatabase } from '../helpers/reset-db.js';

const prisma = createPrismaClient();
const HTTPS = { 'X-Forwarded-Proto': 'https' };

beforeEach(() => resetDatabase(prisma));
afterEach(() => vi.unstubAllEnvs());
afterAll(() => prisma.$disconnect());

function productionApp() {
  vi.stubEnv('NODE_ENV', 'production');
  vi.stubEnv('SESSION_SECRET', 'a-secret-for-this-test');
  vi.stubEnv('OPEN_SIGNUP', 'true');
  return createApp({ prisma });
}

const sessionCookie = (res: request.Response) =>
  ((res.headers['set-cookie'] ?? []) as unknown as string[]).find((c) => c.startsWith('lc.sid='));

describe('behind the hosting proxy', () => {
  it('sends a secure session cookie when the proxy reports HTTPS', async () => {
    const res = await request(productionApp()).get('/sign-in').set(HTTPS);
    expect(sessionCookie(res)).toMatch(/; Secure/i);
  });

  it('signs in through the proxy', async () => {
    await registerOwnerViaForm(createApp({ prisma }), TOM);
    const app = productionApp();

    const form = await request(app).get('/sign-in').set(HTTPS);
    const token = /name="_csrf" value="([^"]+)"/.exec(form.text)?.[1] ?? '';
    const signIn = await request(app)
      .post('/sign-in')
      .set(HTTPS)
      .set('Cookie', sessionCookie(form)?.split(';')[0] ?? '')
      .type('form')
      .send({ _csrf: token, email: TOM.email, password: TOM.password });
    expect(signIn.status).toBe(303);

    const home = await request(app)
      .get('/')
      .set(HTTPS)
      .set('Cookie', sessionCookie(signIn)?.split(';')[0] ?? '');
    expect(home.text).toContain('Signed in as Tom');
  });

  it('ignores the header outside production', () => {
    expect(createApp({ prisma }).get('trust proxy')).toBe(false);
  });
});
