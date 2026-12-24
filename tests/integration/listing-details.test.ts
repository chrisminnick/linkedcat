import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createAdmin } from '../../src/accounts/admin.js';
import { createApp } from '../../src/app.js';
import { createPrismaClient } from '../../src/db.js';
import { seedCategories } from '../../src/listings/categories.js';
import { idOf, MIA, signedInOwner } from '../helpers/connections.js';
import { submitForm } from '../helpers/http.js';
import { categoryId, createListing } from '../helpers/listings.js';
import { signIn, TOM } from '../helpers/owners.js';
import { resetDatabase } from '../helpers/reset-db.js';

const prisma = createPrismaClient();
const app = createApp({ prisma });
const ADA = { email: 'ada@example.com', password: 'Admin1234', displayName: 'Ada' };

beforeEach(async () => {
  await resetDatabase(prisma);
  await seedCategories(prisma);
});
afterAll(() => prisma.$disconnect());

async function fields(change: Record<string, string> = {}) {
  return {
    name: 'Purrfect <Grooming>',
    categoryId: String(await categoryId(prisma, 'Grooming')),
    description: 'Gentle grooming.\nWeekends too.',
    state: 'TX',
    city: 'Austin',
    url: 'https://purrfect.example/book',
    ...change,
  };
}

async function tomListing(change: Record<string, string> = {}) {
  const tom = await signedInOwner(app, TOM);
  await createListing(tom, await fields(change));
  return { tom, listing: await prisma.listing.findFirstOrThrow(), tomId: await idOf(prisma, TOM) };
}

describe('A25: listing details', () => {
  it('shows every field and links the poster to their profile', async () => {
    const { listing, tomId } = await tomListing();
    const mia = await signedInOwner(app, MIA);
    const page = await mia.get(`/listings/${listing.id}`);
    expect(page.status).toBe(200);
    expect(page.text).toContain('<h1>Purrfect &lt;Grooming&gt;</h1>');
    expect(page.text).toContain(
      `<a href="/listings?category=${await categoryId(prisma, 'Grooming')}">Pet services › Grooming</a>`,
    );
    expect(page.text).toContain('Gentle grooming.\nWeekends too.');
    expect(page.text).toContain('Austin, Texas');
    expect(page.text).toContain(
      '<a href="https://purrfect.example/book" rel="nofollow ugc noopener noreferrer">https://purrfect.example/book</a>',
    );
    expect(page.text).toContain(`<a href="/owners/${tomId}">Tom</a>`);
    expect(page.text).not.toContain(`/listings/${listing.id}/edit`);
  });

  it('leaves out location and URL when not given', async () => {
    const { listing } = await tomListing({ state: '', city: '', url: '' });
    const page = await (await signedInOwner(app, MIA)).get(`/listings/${listing.id}`);
    expect(page.text).not.toContain('Location');
    expect(page.text).not.toContain('Website');
  });

  it('is linked from the browse results', async () => {
    const { tom, listing } = await tomListing();
    expect((await tom.get('/listings')).text).toContain(
      `<a href="/listings/${listing.id}">Purrfect &lt;Grooming&gt;</a>`,
    );
  });

  it('shows Edit and Delete to the owner and to admins', async () => {
    const { tom, listing } = await tomListing();
    const own = await tom.get(`/listings/${listing.id}`);
    expect(own.text).toContain(`href="/listings/${listing.id}/edit"`);
    expect(own.text).toContain(`action="/listings/${listing.id}/delete"`);
    await createAdmin(prisma, ADA);
    const ada = request.agent(app);
    await signIn(ada, ADA);
    expect((await ada.get(`/listings/${listing.id}`)).text).toContain(
      `href="/listings/${listing.id}/edit"`,
    );
  });

  it('returns to the details page after an edit', async () => {
    const { tom, listing } = await tomListing();
    const res = await submitForm(
      tom,
      `/listings/${listing.id}/edit`,
      `/listings/${listing.id}/edit`,
      await fields({ name: 'Renamed' }),
    );
    expect(res.headers.location).toBe(`/listings/${listing.id}`);
    const page = await tom.get(`/listings/${listing.id}`);
    expect(page.text).toContain('Your listing has been saved.');
    expect(page.text).toContain('<h1>Renamed</h1>');
  });
});

describe('T24: missing and held listings', () => {
  it('returns not found for unknown ids', async () => {
    const tom = await signedInOwner(app, TOM);
    for (const id of ['99999', 'abc']) expect((await tom.get(`/listings/${id}`)).status).toBe(404);
  });

  it('hides a held listing from others but shows it to its author and admins, marked pending', async () => {
    const { tom, listing } = await tomListing({ description: 'Casino grooming' });
    expect(listing.status).toBe('pending');
    const mia = await signedInOwner(app, MIA);
    expect((await mia.get(`/listings/${listing.id}`)).status).toBe(404);
    const own = await tom.get(`/listings/${listing.id}`);
    expect(own.status).toBe(200);
    expect(own.text).toContain('Pending review');
    await createAdmin(prisma, ADA);
    const ada = request.agent(app);
    await signIn(ada, ADA);
    expect((await ada.get(`/listings/${listing.id}`)).status).toBe(200);
  });

  it('requires sign-in (N1)', async () => {
    const { listing } = await tomListing();
    expect((await request(app).get(`/listings/${listing.id}`)).status).toBe(303);
  });
});
