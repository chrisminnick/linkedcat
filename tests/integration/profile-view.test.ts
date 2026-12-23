import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { createPrismaClient } from '../../src/db.js';
import { csrfToken, submitForm } from '../helpers/http.js';
import { registerOwnerViaForm, signIn, TOM, type OwnerCredentials } from '../helpers/owners.js';
import { resetDatabase } from '../helpers/reset-db.js';

const prisma = createPrismaClient();
const uploadDir = mkdtempSync(path.join(tmpdir(), 'linkedcat-view-'));
const app = createApp({ prisma, uploadDir });
const MIA: OwnerCredentials = {
  email: 'mia@example.com',
  password: 'Mittens12',
  displayName: 'Mia',
};

beforeEach(() => resetDatabase(prisma));
afterAll(async () => {
  await prisma.$disconnect();
  rmSync(uploadDir, { recursive: true, force: true });
});

async function signedIn(owner: OwnerCredentials) {
  const agent = await registerOwnerViaForm(app, owner);
  await signIn(agent, owner);
  return agent;
}

async function idOf(owner: OwnerCredentials) {
  return (await prisma.user.findUniqueOrThrow({ where: { email: owner.email } })).id;
}

describe('T08.1: viewing an owner profile', () => {
  it("shows another owner's name, cats, location and photo, but not their email", async () => {
    const mia = await signedIn(MIA);
    await submitForm(mia, '/profile/edit', '/profile/edit', {
      displayName: 'Mia',
      state: 'NM',
      city: 'Santa Fe',
    });
    await submitForm(mia, '/profile/edit', '/profile/cats', { name: 'Luna' });
    await submitForm(mia, '/profile/edit', '/profile/cats', { name: 'Sol' });
    const token = await csrfToken(mia, '/profile/edit');
    await mia
      .post('/profile/photo')
      .field('_csrf', token)
      .attach('photo', readFileSync('tests/fixtures/photos/cat.png'), 'cat.png');
    const photo = (await prisma.user.findUniqueOrThrow({ where: { email: MIA.email } }))
      .photoFilename;

    const tom = await signedIn(TOM);
    const res = await tom.get(`/owners/${await idOf(MIA)}`);
    expect(res.status).toBe(200);
    expect(res.text).toContain('<h1>Mia</h1>');
    expect(res.text).toContain('Santa Fe, New Mexico');
    expect(res.text).toMatch(/Luna[\s\S]*Sol/);
    expect(res.text).toContain(`src="/photos/${photo}"`);
    expect(res.text).toContain('alt="Photo of Mia"');
    expect(res.text).not.toContain(MIA.email);
    expect(res.text).not.toContain('href="/profile/edit">Edit your profile');
  });

  it('shows clear text when an owner has no cats, location or photo', async () => {
    await registerOwnerViaForm(app, MIA);
    const tom = await signedIn(TOM);
    const res = await tom.get(`/owners/${await idOf(MIA)}`);
    expect(res.text).toContain('No cats listed yet.');
    expect(res.text).toContain('Location not shared.');
    expect(res.text).not.toContain('<img');
  });

  it('offers an edit link on your own profile, and a My profile link in the header', async () => {
    const tom = await signedIn(TOM);
    const tomId = await idOf(TOM);
    const home = await tom.get('/');
    expect(home.text).toContain(`href="/owners/${tomId}">My profile`);
    const own = await tom.get(`/owners/${tomId}`);
    expect(own.text).toContain('href="/profile/edit">Edit your profile');
  });

  it.each(['99999', 'abc', '1.5', '-1'])('returns not found for owner id %s', async (id) => {
    const tom = await signedIn(TOM);
    const res = await tom.get(`/owners/${id}`);
    expect(res.status).toBe(404);
    expect(res.text).toContain('Owner not found');
  });

  it('requires sign-in (N1)', async () => {
    await registerOwnerViaForm(app, MIA);
    const res = await request(app).get(`/owners/${await idOf(MIA)}`);
    expect(res.status).toBe(303);
    expect(res.headers.location).toMatch(/^\/sign-in\?next=/);
  });

  it('escapes owner and cat names', async () => {
    const mia = await signedIn({ ...MIA, displayName: '<i>Mia</i>' });
    await submitForm(mia, '/profile/edit', '/profile/cats', { name: '<script>x</script>' });
    const tom = await signedIn(TOM);
    const res = await tom.get(`/owners/${await idOf(MIA)}`);
    expect(res.text).not.toContain('<i>Mia</i>');
    expect(res.text).not.toContain('<script>x</script>');
  });
});
