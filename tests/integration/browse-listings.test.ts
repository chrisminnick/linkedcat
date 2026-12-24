import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createAdmin } from '../../src/accounts/admin.js';
import { createApp } from '../../src/app.js';
import { createPrismaClient } from '../../src/db.js';
import { seedCategories } from '../../src/listings/categories.js';
import { idOf, signedInOwner } from '../helpers/connections.js';
import { submitForm } from '../helpers/http.js';
import { categoryId } from '../helpers/listings.js';
import { signIn, TOM } from '../helpers/owners.js';
import { resetDatabase } from '../helpers/reset-db.js';

const prisma = createPrismaClient();
const app = createApp({ prisma });

beforeEach(async () => {
  await resetDatabase(prisma);
  await seedCategories(prisma);
});
afterAll(() => prisma.$disconnect());

let minutes = 1000;
async function listing(
  ownerId: number,
  name: string,
  category: string,
  extra: Record<string, unknown> = {},
) {
  minutes -= 1;
  return prisma.listing.create({
    data: {
      ownerId,
      name,
      categoryId: await categoryId(prisma, category),
      description: `About ${name}`,
      createdAt: new Date(Date.now() - minutes * 60_000),
      ...extra,
    },
  });
}

const names = (html: string) =>
  [...html.matchAll(/<h2 class="listing-name"><a href="\/listings\/\d+">([^<]*)<\/a><\/h2>/g)].map(
    (m) => m[1],
  );

async function setup() {
  const tom = await signedInOwner(app, TOM);
  const tomId = await idOf(prisma, TOM);
  await listing(tomId, 'Paws Vet', 'Veterinary care', { state: 'CO', city: 'Boulder' });
  await listing(tomId, 'Fluffy Cuts', 'Grooming');
  await listing(tomId, 'Services general', 'Pet services');
  await listing(tomId, 'Crunchy Kibble', 'Food & treats');
  await listing(tomId, 'Held casino', 'Grooming', { status: 'pending' });
  return { tom, tomId };
}

describe('A3 (filter part): listing results', () => {
  it('lists published listings newest first with name, category and location', async () => {
    const { tom } = await setup();
    const page = await tom.get('/listings');
    expect(page.status).toBe(200);
    expect(names(page.text)).toEqual([
      'Crunchy Kibble',
      'Services general',
      'Fluffy Cuts',
      'Paws Vet',
    ]);
    expect(page.text).toMatch(
      /Paws Vet<\/a><\/h2>[\s\S]*?Pet services › Veterinary care[\s\S]*?Boulder, Colorado/,
    );
    expect(page.text).toMatch(
      /Services general<\/a><\/h2>[\s\S]*?<p class="listing-category">Pet services<\/p>/,
    );
    expect(page.text).not.toContain('Held casino');
  });

  it('is linked from the navigation and offers adding a listing', async () => {
    const { tom } = await setup();
    expect((await tom.get('/')).text).toMatch(/<a href="\/listings">.*Listings<\/a>/);
    expect((await tom.get('/listings')).text).toContain('href="/listings/new"');
  });

  it('pages 20 at a time and keeps the filter in the page links', async () => {
    const { tom, tomId } = await setup();
    for (let i = 1; i <= 22; i++)
      await listing(tomId, `Groomer ${String(i).padStart(2, '0')}`, 'Grooming');
    const grooming = await categoryId(prisma, 'Grooming');
    const first = await tom.get(`/listings?category=${grooming}`);
    expect(names(first.text)).toHaveLength(20);
    expect(first.text).toContain(`href="/listings?category=${grooming}&amp;page=2">Next page</a>`);
    const second = await tom.get(`/listings?category=${grooming}&page=2`);
    expect(names(second.text)).toEqual(['Groomer 02', 'Groomer 01', 'Fluffy Cuts']);
    expect(second.text).toContain(
      `href="/listings?category=${grooming}&amp;page=1">Previous page</a>`,
    );
  });

  it('requires sign-in (N1)', async () => {
    expect((await request(app).get('/listings')).status).toBe(303);
  });
});

describe('A27: category filtering includes subcategories', () => {
  it('a parent category returns its own and its subcategories’ listings', async () => {
    const { tom } = await setup();
    const res = await tom.get(`/listings?category=${await categoryId(prisma, 'Pet services')}`);
    expect(names(res.text)).toEqual(['Services general', 'Fluffy Cuts', 'Paws Vet']);
    expect(res.text).toContain('3 listings in Pet services');
  });

  it('a subcategory returns only its listings', async () => {
    const { tom } = await setup();
    const res = await tom.get(`/listings?category=${await categoryId(prisma, 'Grooming')}`);
    expect(names(res.text)).toEqual(['Fluffy Cuts']);
    expect(res.text).toContain('1 listing in Pet services › Grooming');
    expect(res.text).toContain(`<option value="${await categoryId(prisma, 'Grooming')}" selected>`);
  });
});

describe('A5: no results', () => {
  it('shows a clear message and a way to clear the filter', async () => {
    const { tom } = await setup();
    const res = await tom.get(`/listings?category=${await categoryId(prisma, 'Behavior')}`);
    expect(names(res.text)).toEqual([]);
    expect(res.text).toContain('No listings in Pet questions › Behavior yet.');
    expect(res.text).toContain('<a href="/listings">Clear filter</a>');
  });

  it.each(['99999', 'abc'])(
    'treats an unknown category (%s) as no results with a way back',
    async (value) => {
      const { tom } = await setup();
      const res = await tom.get(`/listings?category=${value}`);
      expect(res.status).toBe(200);
      expect(names(res.text)).toEqual([]);
      expect(res.text).toContain('That category does not exist.');
      expect(res.text).toContain('<a href="/listings">Clear filter</a>');
    },
  );

  it('says so when there are no listings at all', async () => {
    const tom = await signedInOwner(app, TOM);
    expect((await tom.get('/listings')).text).toContain('No listings yet.');
  });
});

describe('A22 (filter part): a category added by an admin appears in the filter', () => {
  it('lists the new category', async () => {
    const ada = { email: 'ada@example.com', password: 'Admin1234', displayName: 'Ada' };
    await createAdmin(prisma, ada);
    const agent = request.agent(app);
    await signIn(agent, ada);
    await submitForm(agent, '/admin/categories', '/admin/categories', {
      name: 'Pet events',
      parentId: '',
    });
    const id = await categoryId(prisma, 'Pet events');
    expect((await agent.get('/listings')).text).toContain(
      `<option value="${id}">Pet events</option>`,
    );
  });
});
