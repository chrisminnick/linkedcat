import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { createPrismaClient } from '../../src/db.js';
import { csrfToken, submitForm } from '../helpers/http.js';
import { registerOwnerViaForm, signIn, TOM } from '../helpers/owners.js';
import { resetDatabase } from '../helpers/reset-db.js';

const prisma = createPrismaClient();
const app = createApp({ prisma });
const GENERIC_ERROR = 'Email or password is incorrect.';

beforeEach(() => resetDatabase(prisma));
afterAll(() => prisma.$disconnect());

function sessionCookie(res: { headers: Record<string, unknown> }): string | undefined {
  const raw = res.headers['set-cookie'];
  const cookies = Array.isArray(raw) ? (raw as string[]) : [];
  return cookies.find((c) => c.startsWith('lc.sid='))?.split(';')[0];
}

describe('A8: sign-in, sign-out and the sign-in requirement', () => {
  it('signs in with correct credentials and shows who is signed in', async () => {
    const agent = await registerOwnerViaForm(app);
    const res = await signIn(agent);
    expect(res.status).toBe(303);
    expect(res.headers.location).toBe('/');
    const home = await agent.get('/');
    expect(home.status).toBe(200);
    expect(home.text).toContain('Signed in as Tom');
  });

  it('accepts the email in any case', async () => {
    const agent = await registerOwnerViaForm(app);
    const res = await signIn(agent, { ...TOM, email: '  TOM@Example.com ' });
    expect(res.status).toBe(303);
  });

  it('gives the same generic error for a wrong password and an unknown email', async () => {
    await registerOwnerViaForm(app);
    const wrongPassword = await signIn(request.agent(app), { ...TOM, password: 'Wrong1234' });
    const unknownEmail = await signIn(request.agent(app), { ...TOM, email: 'nobody@example.com' });
    for (const res of [wrongPassword, unknownEmail]) {
      expect(res.status).toBe(401);
      expect(res.text).toContain(GENERIC_ERROR);
    }
    expect(wrongPassword.text.replace(/name="_csrf" value="[^"]+"/, '')).toBe(
      unknownEmail.text
        .replace(/name="_csrf" value="[^"]+"/, '')
        .replace('nobody@example.com', TOM.email),
    );
  });

  it('keeps a failed sign-in signed out', async () => {
    await registerOwnerViaForm(app);
    const agent = request.agent(app);
    await signIn(agent, { ...TOM, password: 'Wrong1234' });
    const home = await agent.get('/');
    expect(home.status).toBe(303);
    expect(home.headers.location).toBe('/sign-in?next=%2F');
  });

  it('signing out ends the session', async () => {
    const agent = await registerOwnerViaForm(app);
    await signIn(agent);
    const res = await submitForm(agent, '/', '/sign-out', {});
    expect(res.status).toBe(303);
    expect(res.headers.location).toBe('/sign-in');
    const home = await agent.get('/');
    expect(home.status).toBe(303);
  });

  it('sign-out requires a CSRF token', async () => {
    const agent = await registerOwnerViaForm(app);
    await signIn(agent);
    const res = await agent.post('/sign-out').type('form').send({});
    expect(res.status).toBe(403);
    expect((await agent.get('/')).status).toBe(200);
  });

  it('sign-in requires a CSRF token', async () => {
    await registerOwnerViaForm(app);
    const res = await request(app)
      .post('/sign-in')
      .type('form')
      .send({ email: TOM.email, password: TOM.password });
    expect(res.status).toBe(403);
  });

  it('redirects signed-out visitors from protected pages to sign-in (N1)', async () => {
    for (const path of ['/', '/some/future/page?x=1']) {
      const res = await request(app).get(path);
      expect(res.status).toBe(303);
      expect(res.headers.location).toBe(`/sign-in?next=${encodeURIComponent(path)}`);
    }
  });

  it('lets signed-out visitors reach only sign-up, sign-in and health', async () => {
    for (const path of ['/register', '/sign-in', '/health']) {
      expect((await request(app).get(path)).status).toBe(200);
    }
  });

  it('returns to the requested page after signing in', async () => {
    const agent = await registerOwnerViaForm(app);
    const token = await csrfToken(agent, '/sign-in?next=%2Fsome%2Fpage');
    const res = await agent
      .post('/sign-in')
      .type('form')
      .send({ email: TOM.email, password: TOM.password, next: '/some/page', _csrf: token });
    expect(res.headers.location).toBe('/some/page');
  });

  it('ignores a next value that points off-site', async () => {
    await registerOwnerViaForm(app);
    for (const next of ['https://evil.example', '//evil.example', '/\\evil.example']) {
      // Each attempt needs its own session: signing in replaces the session and its token.
      const agent = request.agent(app);
      const token = await csrfToken(agent, '/sign-in');
      const res = await agent
        .post('/sign-in')
        .type('form')
        .send({ email: TOM.email, password: TOM.password, next, _csrf: token });
      expect(res.headers.location).toBe('/');
    }
  });

  it('issues a new session id on sign-in', async () => {
    const agent = await registerOwnerViaForm(app);
    const page = await agent.get('/sign-in');
    const before = sessionCookie(page);
    const res = await signIn(agent);
    const after = sessionCookie(res);
    expect(before).toBeDefined();
    expect(after).toBeDefined();
    expect(after).not.toBe(before);
  });

  it('keeps the session after a server restart (sessions are stored in the database)', async () => {
    const agent = await registerOwnerViaForm(app);
    const res = await signIn(agent);
    const cookie = sessionCookie(res);
    expect(cookie).toBeDefined();
    const restarted = createApp({ prisma });
    const home = await request(restarted)
      .get('/')
      .set('Cookie', cookie ?? '');
    expect(home.status).toBe(200);
    expect(home.text).toContain('Signed in as Tom');
  });

  it('sends signed-in owners away from the sign-in and sign-up pages', async () => {
    const agent = await registerOwnerViaForm(app);
    await signIn(agent);
    for (const path of ['/sign-in', '/register']) {
      const res = await agent.get(path);
      expect(res.status).toBe(303);
      expect(res.headers.location).toBe('/');
    }
  });

  it('sets a session cookie that scripts cannot read', async () => {
    const agent = await registerOwnerViaForm(app);
    const res = await signIn(agent);
    const raw = (res.headers['set-cookie'] as unknown as string[]).find((c) =>
      c.startsWith('lc.sid='),
    );
    expect(raw).toMatch(/HttpOnly/i);
    expect(raw).toMatch(/SameSite=Lax/i);
  });
});
