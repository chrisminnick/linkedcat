import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { createPrismaClient } from '../../src/db.js';
import { registerOwnerViaForm, signIn, TOM } from '../helpers/owners.js';
import { resetDatabase } from '../helpers/reset-db.js';

const prisma = createPrismaClient();
const app = createApp({ prisma });

beforeEach(() => resetDatabase(prisma));
afterAll(() => prisma.$disconnect());

let n = 0;
async function owner(
  displayName: string,
  state: string | null,
  city: string | null,
  cats: string[] = [],
) {
  n += 1;
  return prisma.user.create({
    data: {
      email: `owner${n}@example.com`,
      passwordHash: 'x',
      displayName,
      state,
      city,
      cats: { create: cats.map((name) => ({ name })) },
    },
  });
}

async function viewer() {
  const agent = await registerOwnerViaForm(app, { ...TOM, displayName: 'Viewer' });
  await signIn(agent);
  return agent;
}

const links = (html: string, cls: string) =>
  [...html.matchAll(new RegExp(`<a class="${cls}" href="([^"]+)">([^<]+)</a>`, 'g'))].map((m) => [
    m[1],
    m[2],
  ]);

describe('A13: owner directory', () => {
  beforeEach(async () => {
    await owner('Alice', 'TX', 'Austin', ['Biscuit']);
    await owner('Ben', 'TX', 'austin');
    await owner('Cy', 'TX', 'El Paso');
    await owner('Dee', 'NM', 'Taos');
    await owner('Eli', null, null);
  });

  it('lists only states that have owners, by name, with counts', async () => {
    const agent = await viewer();
    const res = await agent.get('/directory');
    expect(res.status).toBe(200);
    expect(links(res.text, 'place')).toEqual([
      ['/directory/NM', 'New Mexico'],
      ['/directory/TX', 'Texas'],
    ]);
    expect(res.text).toMatch(/Texas<\/a>\s*<span class="count">3 owners<\/span>/);
    expect(res.text).toMatch(/New Mexico<\/a>\s*<span class="count">1 owner<\/span>/);
  });

  it("lists a state's cities, treating different capitalizations as one city", async () => {
    const agent = await viewer();
    const res = await agent.get('/directory/TX');
    expect(res.status).toBe(200);
    expect(res.text).toContain('<h1>Owners in Texas</h1>');
    expect(links(res.text, 'place')).toEqual([
      ['/directory/TX/Austin', 'Austin'],
      ['/directory/TX/El%20Paso', 'El Paso'],
    ]);
    expect(res.text).toMatch(/Austin<\/a>\s*<span class="count">2 owners<\/span>/);
  });

  it('lists the owners in a city, linking to their profiles', async () => {
    const agent = await viewer();
    const alice = await prisma.user.findFirstOrThrow({ where: { displayName: 'Alice' } });
    const res = await agent.get('/directory/TX/Austin');
    expect(res.status).toBe(200);
    expect(res.text).toContain('<h1>Owners in Austin, Texas</h1>');
    expect(links(res.text, 'owner-name').map(([, name]) => name)).toEqual(['Alice', 'Ben']);
    expect(res.text).toContain(`href="/owners/${alice.id}">Alice</a>`);
    expect(res.text).toContain('Cats: Biscuit');
  });

  it('matches city and state in the address regardless of case', async () => {
    const agent = await viewer();
    const res = await agent.get('/directory/tx/AUSTIN');
    expect(links(res.text, 'owner-name').map(([, name]) => name)).toEqual(['Alice', 'Ben']);
  });

  it('opens a city with an accented name', async () => {
    await owner('Fay', 'NM', 'ESPAÑOLA');
    const agent = await viewer();
    const res = await agent.get(`/directory/NM/${encodeURIComponent('ESPAÑOLA')}`);
    expect(res.status).toBe(200);
    expect(res.text).toContain('Fay');
  });

  it('leaves out owners with no location (N3)', async () => {
    const agent = await viewer();
    const pages = await Promise.all(
      ['/directory', '/directory/TX', '/directory/TX/Austin'].map((p) => agent.get(p)),
    );
    for (const page of pages) expect(page.text).not.toContain('Eli');
  });

  it('explains a state or city with no owners (D13)', async () => {
    const agent = await viewer();
    const state = await agent.get('/directory/VT');
    expect(state.status).toBe(200);
    expect(state.text).toContain('No owners have listed a city in Vermont yet.');
    expect(state.text).toContain('href="/directory">All states</a>');

    const city = await agent.get('/directory/TX/Waco');
    expect(city.status).toBe(200);
    expect(city.text).toContain('No owners have listed Waco, Texas yet.');
    expect(city.text).toContain('href="/directory/TX">All cities in Texas</a>');
  });

  it('returns not found for an unknown state code', async () => {
    const agent = await viewer();
    for (const path of ['/directory/ZZ', '/directory/ZZ/Austin', '/directory/Texas']) {
      const res = await agent.get(path);
      expect(res.status).toBe(404);
      expect(res.text).toContain('State not found');
    }
  });

  it('pages owners 20 at a time', async () => {
    for (let i = 1; i <= 22; i++) await owner(`Pat ${String(i).padStart(2, '0')}`, 'NM', 'Taos');
    const agent = await viewer();
    const first = await agent.get('/directory/NM/Taos');
    expect(links(first.text, 'owner-name')).toHaveLength(20);
    expect(first.text).toContain('href="/directory/NM/Taos?page=2">Next</a>');
    const second = await agent.get('/directory/NM/Taos?page=2');
    expect(links(second.text, 'owner-name').map(([, name]) => name)).toEqual([
      'Pat 20',
      'Pat 21',
      'Pat 22',
    ]);
  });

  it('escapes city names', async () => {
    await owner('Mal', 'CA', '<b>Evil</b>');
    const agent = await viewer();
    const res = await agent.get('/directory/CA');
    expect(res.text).not.toContain('<b>Evil</b>');
    expect(res.text).toContain('&lt;b&gt;Evil&lt;/b&gt;');
  });

  it('requires sign-in (N1) and is linked from the Find owners page', async () => {
    expect((await request(app).get('/directory')).status).toBe(303);
    const agent = await viewer();
    expect((await agent.get('/owners/search')).text).toContain('href="/directory">Directory</a>');
  });
});
