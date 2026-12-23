import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createAdmin } from '../../src/accounts/admin.js';
import { createApp } from '../../src/app.js';
import { createPrismaClient } from '../../src/db.js';
import { seedCategories } from '../../src/listings/categories.js';
import { signedInOwner } from '../helpers/connections.js';
import { submitForm } from '../helpers/http.js';
import { categoryId, createListing } from '../helpers/listings.js';
import { signIn, TOM } from '../helpers/owners.js';
import { resetDatabase } from '../helpers/reset-db.js';

const prisma = createPrismaClient();
const app = createApp({ prisma });

beforeEach(async () => {
  await resetDatabase(prisma);
  await seedCategories(prisma);
});
afterAll(() => prisma.$disconnect());

async function valid() {
  return {
    name: 'Purrfect Grooming',
    categoryId: String(await categoryId(prisma, 'Grooming')),
    description: 'Gentle grooming for nervous cats.',
    state: 'TX',
    city: 'Austin',
    url: 'https://purrfect.example/book',
  };
}

describe('A23: creating a listing', () => {
  it('shows a form with categories grouped under their parents', async () => {
    const tom = await signedInOwner(app, TOM);
    const page = await tom.get('/listings/new');
    expect(page.status).toBe(200);
    expect(page.text).toContain('<optgroup label="Pet services">');
    expect(page.text).toContain(
      `<option value="${await categoryId(prisma, 'Grooming')}">Grooming</option>`,
    );
    expect(page.text).toContain(
      `<option value="${await categoryId(prisma, 'Pet services')}">Pet services (general)</option>`,
    );
  });

  it('creates a listing with every field', async () => {
    const tom = await signedInOwner(app, TOM);
    const res = await createListing(tom, await valid());
    expect(res.status).toBe(303);
    const listing = await prisma.listing.findFirstOrThrow({ include: { owner: true } });
    expect(listing).toMatchObject({
      name: 'Purrfect Grooming',
      description: 'Gentle grooming for nervous cats.',
      state: 'TX',
      city: 'Austin',
      url: 'https://purrfect.example/book',
      status: 'published',
    });
    expect(listing.owner.email).toBe(TOM.email);
    expect((await tom.get(res.headers.location ?? '')).text).toContain(
      'Your listing has been created.',
    );
  });

  it('creates a listing with only the required fields, in a top-level category', async () => {
    const tom = await signedInOwner(app, TOM);
    const res = await createListing(tom, {
      name: 'Is wet food better?',
      categoryId: String(await categoryId(prisma, 'Pet questions')),
      description: 'Looking for opinions.',
      state: '',
      city: '',
      url: '',
    });
    expect(res.status).toBe(303);
    expect(await prisma.listing.findFirstOrThrow()).toMatchObject({
      state: null,
      city: null,
      url: null,
    });
  });

  it('explains each missing required field and creates nothing', async () => {
    const tom = await signedInOwner(app, TOM);
    const res = await createListing(tom, {
      name: ' ',
      categoryId: '',
      description: '',
      state: '',
      city: '',
      url: '',
    });
    expect(res.status).toBe(400);
    for (const message of [
      'Enter a name for the listing.',
      'Choose a category.',
      'Enter a description.',
    ]) {
      expect(res.text).toContain(message);
    }
    expect(await prisma.listing.count()).toBe(0);
  });

  it.each([
    ['an unknown category', { categoryId: '99999' }, 'Choose a category from the list.'],
    [
      'a name over 100 characters',
      { name: 'x'.repeat(101) },
      'Name must be 100 characters or fewer.',
    ],
    [
      'a description over 2,000 characters',
      { description: 'x'.repeat(2001) },
      'Description must be 2,000 characters or fewer.',
    ],
    ['a city without a state', { state: '', city: 'Austin' }, 'Choose a state for the city.'],
    ['a state without a city', { state: 'TX', city: '' }, 'Enter a city for the state.'],
    [
      'a non-web URL',
      { url: 'javascript:alert(1)' },
      'Enter a web address starting with http:// or https://.',
    ],
    [
      'an ftp URL',
      { url: 'ftp://files.example' },
      'Enter a web address starting with http:// or https://.',
    ],
    [
      'text that is not a URL',
      { url: 'not a url' },
      'Enter a web address starting with http:// or https://.',
    ],
  ])('rejects %s with an explanation and creates nothing', async (_label, change, message) => {
    const tom = await signedInOwner(app, TOM);
    const res = await createListing(tom, { ...(await valid()), ...change });
    expect(res.status).toBe(400);
    expect(res.text).toContain(message);
    expect(await prisma.listing.count()).toBe(0);
  });

  it('keeps what was entered after an error', async () => {
    const tom = await signedInOwner(app, TOM);
    const res = await createListing(tom, { ...(await valid()), url: 'nope' });
    expect(res.text).toContain('value="Purrfect Grooming"');
    expect(res.text).toContain(
      `<option value="${await categoryId(prisma, 'Grooming')}" selected>Grooming</option>`,
    );
    expect(res.text).toContain('Gentle grooming for nervous cats.</textarea>');
  });

  it('holds likely spam for review (D7)', async () => {
    const tom = await signedInOwner(app, TOM);
    await createListing(tom, { ...(await valid()), description: 'Best casino deals' });
    const listing = await prisma.listing.findFirstOrThrow();
    expect(listing.status).toBe('pending');
    expect(JSON.parse(listing.spamReasons ?? '[]')).toEqual([
      'Contains a blocked phrase: "casino".',
    ]);
    expect((await tom.get('/listings/new')).text).toContain(
      'Your listing is waiting for review before others can see it.',
    );
  });

  it('needs sign-in and a CSRF token', async () => {
    const tom = await signedInOwner(app, TOM);
    expect(
      (
        await tom
          .post('/listings')
          .type('form')
          .send(await valid())
      ).status,
    ).toBe(403);
    expect((await request(app).get('/listings/new')).status).toBe(303);
    expect(await prisma.listing.count()).toBe(0);
  });
});

describe('A22 (form part): a category added by an admin appears in the listing form', () => {
  it('lists the new category', async () => {
    await createAdmin(prisma, {
      email: 'ada@example.com',
      password: 'Admin1234',
      displayName: 'Ada',
    });
    const ada = request.agent(app);
    await signIn(ada, { email: 'ada@example.com', password: 'Admin1234', displayName: 'Ada' });
    await submitForm(ada, '/admin/categories', '/admin/categories', {
      name: 'Cat cafés',
      parentId: String(await categoryId(prisma, 'Pet services')),
    });
    const tom = await signedInOwner(app, TOM);
    expect((await tom.get('/listings/new')).text).toContain('>Cat cafés</option>');
  });
});

describe('N9: a category with listings cannot be deleted', () => {
  it('refuses with an explanation and keeps the category', async () => {
    const tom = await signedInOwner(app, TOM);
    await createListing(tom, await valid());
    await createAdmin(prisma, {
      email: 'ada@example.com',
      password: 'Admin1234',
      displayName: 'Ada',
    });
    const ada = request.agent(app);
    await signIn(ada, { email: 'ada@example.com', password: 'Admin1234', displayName: 'Ada' });
    const id = await categoryId(prisma, 'Grooming');
    const res = await submitForm(ada, '/admin/categories', `/admin/categories/${id}/delete`, {});
    expect(res.status).toBe(400);
    expect(res.text).toContain(
      '“Grooming” still has listings. Move or delete them before deleting it.',
    );
    expect(await prisma.category.count({ where: { id } })).toBe(1);
    await expect(prisma.category.delete({ where: { id } })).rejects.toThrow();
  });
});
