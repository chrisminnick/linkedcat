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

async function owner(
  displayName: string,
  opts: { state?: string; city?: string; cats?: string[] } = {},
) {
  return prisma.user.create({
    data: {
      email: `${displayName.toLowerCase().replace(/\W/g, '')}@example.com`,
      passwordHash: 'x',
      displayName,
      state: opts.state ?? null,
      city: opts.city ?? null,
      cats: { create: (opts.cats ?? []).map((name) => ({ name })) },
    },
  });
}

async function searcher() {
  const agent = await registerOwnerViaForm(app, { ...TOM, displayName: 'Searcher' });
  await signIn(agent);
  return agent;
}

const names = (html: string) =>
  [...html.matchAll(/<a class="owner-name" href="\/owners\/\d+">([^<]+)<\/a>/g)].map((m) => m[1]);

describe('A12: searching owners', () => {
  beforeEach(async () => {
    await owner('Alice Whitfield', { state: 'TX', city: 'Austin', cats: ['Biscuit'] });
    await owner('Bob Tanaka', { state: 'NM', city: 'Las Cruces', cats: ['Pepper', 'Ziggy'] });
    await owner('Carmen Ruiz', { state: 'OR', city: 'Portland' });
    await owner('Dana Austin');
  });

  it.each([
    ['owner name, partial and any case', 'whit', ['Alice Whitfield']],
    ['cat name', 'ziggy', ['Bob Tanaka']],
    ['city', 'las cru', ['Bob Tanaka']],
    ['state name', 'texas', ['Alice Whitfield']],
    ['part of a state name', 'new mex', ['Bob Tanaka']],
    ['state code', 'OR', ['Carmen Ruiz']],
    ['several fields at once', 'austin', ['Alice Whitfield', 'Dana Austin']],
  ])('finds owners by %s', async (_label, q, expected) => {
    const agent = await searcher();
    const res = await agent.get(`/owners/search?q=${encodeURIComponent(q)}`);
    expect(res.status).toBe(200);
    expect(names(res.text)).toEqual(expected);
  });

  it('shows each result with location and cats, linking to the profile', async () => {
    const agent = await searcher();
    const bob = await prisma.user.findFirstOrThrow({ where: { displayName: 'Bob Tanaka' } });
    const res = await agent.get('/owners/search?q=tanaka');
    expect(res.text).toContain(`href="/owners/${bob.id}">Bob Tanaka</a>`);
    expect(res.text).toContain('Las Cruces, New Mexico');
    expect(res.text).toContain('Cats: Pepper, Ziggy');
  });

  it('shows a clear no-results message (D13)', async () => {
    const agent = await searcher();
    const res = await agent.get('/owners/search?q=zebra');
    expect(res.status).toBe(200);
    expect(res.text).toContain('No owners match “zebra”.');
    expect(names(res.text)).toEqual([]);
  });

  it('treats % and _ as plain characters', async () => {
    const agent = await searcher();
    for (const q of ['%', '_', 'a%n']) {
      const res = await agent.get(`/owners/search?q=${encodeURIComponent(q)}`);
      expect(names(res.text)).toEqual([]);
    }
  });

  it('finds accented names', async () => {
    await owner('Élan');
    const agent = await searcher();
    const res = await agent.get(`/owners/search?q=${encodeURIComponent('Élan')}`);
    expect(names(res.text)).toEqual(['Élan']);
  });

  it('sorts names by code point, whatever the database locale', async () => {
    await owner('alma kit');
    await owner('Zoe kit');
    const agent = await searcher();
    expect(names((await agent.get('/owners/search?q=kit')).text)).toEqual(['Zoe kit', 'alma kit']);
  });

  it('shows only the form for an empty search', async () => {
    const agent = await searcher();
    for (const path of ['/owners/search', '/owners/search?q=%20%20']) {
      const res = await agent.get(path);
      expect(res.status).toBe(200);
      expect(res.text).toContain('name="q"');
      expect(names(res.text)).toEqual([]);
      expect(res.text).not.toContain('No owners match');
    }
  });

  it('rejects a search over 100 characters', async () => {
    const agent = await searcher();
    const res = await agent.get(`/owners/search?q=${'a'.repeat(101)}`);
    expect(res.status).toBe(400);
    expect(res.text).toContain('Search must be 100 characters or fewer.');
  });

  it('keeps the search text in the box, escaped', async () => {
    const agent = await searcher();
    const res = await agent.get(`/owners/search?q=${encodeURIComponent('"><b>x')}`);
    expect(res.text).toContain('value="&#34;&gt;&lt;b&gt;x"');
    expect(res.text).not.toContain('<b>x');
  });

  it('requires sign-in (N1)', async () => {
    const res = await request(app).get('/owners/search?q=alice');
    expect(res.status).toBe(303);
  });

  it('is linked from the menu and searched from the header', async () => {
    const agent = await searcher();
    const { text } = await agent.get('/');
    expect(text).toMatch(/href="\/owners\/search">.*Find owners<\/a>/);
    expect(text).toContain('action="/owners/search"');
  });
});

describe('A12: search results are paginated', () => {
  it('shows 20 per page with next and previous links', async () => {
    for (let i = 1; i <= 25; i++) await owner(`Kit ${String(i).padStart(2, '0')}`);
    const agent = await searcher();
    const first = await agent.get('/owners/search?q=kit');
    expect(names(first.text)).toHaveLength(20);
    expect(names(first.text)[0]).toBe('Kit 01');
    expect(first.text).toContain('href="/owners/search?q=kit&amp;page=2">Next</a>');
    expect(first.text).not.toContain('>Previous</a>');

    const second = await agent.get('/owners/search?q=kit&page=2');
    expect(names(second.text)).toEqual(['Kit 21', 'Kit 22', 'Kit 23', 'Kit 24', 'Kit 25']);
    expect(second.text).toContain('href="/owners/search?q=kit&amp;page=1">Previous</a>');
    expect(second.text).not.toContain('>Next</a>');
  });
});
