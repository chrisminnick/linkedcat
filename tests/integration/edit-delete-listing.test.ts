import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createAdmin } from '../../src/accounts/admin.js';
import { createApp } from '../../src/app.js';
import { createPrismaClient } from '../../src/db.js';
import { seedCategories } from '../../src/listings/categories.js';
import { MIA, signedInOwner } from '../helpers/connections.js';
import { submitForm } from '../helpers/http.js';
import { categoryId, createListing } from '../helpers/listings.js';
import { signIn, TOM, type OwnerCredentials } from '../helpers/owners.js';
import { resetDatabase } from '../helpers/reset-db.js';

const prisma = createPrismaClient();
const app = createApp({ prisma });
const ADA: OwnerCredentials = {
  email: 'ada@example.com',
  password: 'Admin1234',
  displayName: 'Ada',
};

beforeEach(async () => {
  await resetDatabase(prisma);
  await seedCategories(prisma);
});
afterAll(() => prisma.$disconnect());

type Agent = Awaited<ReturnType<typeof signedInOwner>>;

async function fields(change: Record<string, string> = {}) {
  return {
    name: 'Purrfect Grooming',
    categoryId: String(await categoryId(prisma, 'Grooming')),
    description: 'Gentle grooming for nervous cats.',
    state: 'TX',
    city: 'Austin',
    url: 'https://purrfect.example',
    ...change,
  };
}

async function tomWithListing() {
  const tom = await signedInOwner(app, TOM);
  await createListing(tom, await fields());
  const listing = await prisma.listing.findFirstOrThrow();
  return { tom, listing };
}

const edit = (agent: Agent, id: number, data: Record<string, string>) =>
  submitForm(agent, `/listings/${id}/edit`, `/listings/${id}/edit`, data);
const remove = (agent: Agent, id: number) =>
  submitForm(agent, `/listings/${id}/edit`, `/listings/${id}/delete`, {});

async function adminAgent(): Promise<Agent> {
  await createAdmin(prisma, ADA);
  const agent = request.agent(app);
  await signIn(agent, ADA);
  return agent;
}

describe('A24: an owner edits and deletes their own listing', () => {
  it('shows the edit form filled in with the current values', async () => {
    const { tom, listing } = await tomWithListing();
    const page = await tom.get(`/listings/${listing.id}/edit`);
    expect(page.status).toBe(200);
    expect(page.text).toContain('value="Purrfect Grooming"');
    expect(page.text).toContain(`<option value="${listing.categoryId}" selected>Grooming</option>`);
    expect(page.text).toContain('Gentle grooming for nervous cats.</textarea>');
    expect(page.text).toContain('<option value="TX" selected>Texas</option>');
    expect(page.text).toContain('value="https://purrfect.example/"');
    expect(page.text).toContain(`action="/listings/${listing.id}/delete"`);
  });

  it('saves changes, including clearing optional fields', async () => {
    const { tom, listing } = await tomWithListing();
    const res = await edit(
      tom,
      listing.id,
      await fields({
        name: 'Purrfect Grooming & Spa',
        categoryId: String(await categoryId(prisma, 'Pet services')),
        state: '',
        city: '',
        url: '',
      }),
    );
    expect(res.status).toBe(303);
    expect(await prisma.listing.findUniqueOrThrow({ where: { id: listing.id } })).toMatchObject({
      name: 'Purrfect Grooming & Spa',
      categoryId: await categoryId(prisma, 'Pet services'),
      state: null,
      city: null,
      url: null,
      status: 'published',
    });
    expect((await tom.get(res.headers.location ?? '')).text).toContain(
      'Your listing has been saved.',
    );
  });

  it('applies the same validation as creating, keeping the old values', async () => {
    const { tom, listing } = await tomWithListing();
    const res = await edit(tom, listing.id, await fields({ name: '', url: 'ftp://x.example' }));
    expect(res.status).toBe(400);
    expect(res.text).toContain('Enter a name for the listing.');
    expect(res.text).toContain('Enter a web address starting with http:// or https://.');
    expect((await prisma.listing.findUniqueOrThrow({ where: { id: listing.id } })).name).toBe(
      'Purrfect Grooming',
    );
  });

  it('re-runs the spam check on owner edits (N6), ignoring the listing itself', async () => {
    const { tom, listing } = await tomWithListing();
    await edit(tom, listing.id, await fields());
    expect((await prisma.listing.findUniqueOrThrow({ where: { id: listing.id } })).status).toBe(
      'published',
    );

    const res = await edit(
      tom,
      listing.id,
      await fields({ description: 'Free money for cat owners' }),
    );
    const held = await prisma.listing.findUniqueOrThrow({ where: { id: listing.id } });
    expect(held.status).toBe('pending');
    expect(JSON.parse(held.spamReasons ?? '[]')).toEqual([
      'Contains a blocked phrase: "free money".',
    ]);
    expect((await tom.get(res.headers.location ?? '')).text).toContain(
      'Your listing is waiting for review before others can see it.',
    );

    await edit(tom, listing.id, await fields());
    const clean = await prisma.listing.findUniqueOrThrow({ where: { id: listing.id } });
    expect(clean).toMatchObject({ status: 'published', spamReasons: null });
  });

  it('deletes the listing', async () => {
    const { tom, listing } = await tomWithListing();
    const res = await remove(tom, listing.id);
    expect(res.status).toBe(303);
    expect(await prisma.listing.count()).toBe(0);
    expect((await tom.get(res.headers.location ?? '')).text).toContain(
      'Your listing has been deleted.',
    );
  });
});

describe("A24 / D13: changing someone else's listing is forbidden", () => {
  it('gets 403 on the edit page, edit and delete, and nothing changes', async () => {
    const { listing } = await tomWithListing();
    const mia = await signedInOwner(app, MIA);
    const page = await mia.get(`/listings/${listing.id}/edit`);
    expect(page.status).toBe(403);
    expect(page.text).toContain('You can only change your own listings.');
    expect(
      (
        await submitForm(
          mia,
          '/',
          `/listings/${listing.id}/edit`,
          await fields({ name: 'Hijacked' }),
        )
      ).status,
    ).toBe(403);
    expect((await submitForm(mia, '/', `/listings/${listing.id}/delete`, {})).status).toBe(403);
    expect(await prisma.listing.findUniqueOrThrow({ where: { id: listing.id } })).toMatchObject({
      name: 'Purrfect Grooming',
    });
  });

  it('returns not found for unknown listings and needs a CSRF token', async () => {
    const { tom, listing } = await tomWithListing();
    expect((await tom.get('/listings/99999/edit')).status).toBe(404);
    expect((await remove(tom, 99999)).status).toBe(404);
    expect((await tom.post(`/listings/${listing.id}/delete`).type('form').send({})).status).toBe(
      403,
    );
    expect(await prisma.listing.count()).toBe(1);
  });
});

describe('A24: an admin can edit and delete any listing', () => {
  it("edits another owner's listing without the spam check (N6), keeping the owner", async () => {
    const { listing } = await tomWithListing();
    const ada = await adminAgent();
    expect((await ada.get(`/listings/${listing.id}/edit`)).status).toBe(200);
    const res = await edit(
      ada,
      listing.id,
      await fields({ description: 'Click here to book: casino-free grooming' }),
    );
    expect(res.status).toBe(303);
    const saved = await prisma.listing.findUniqueOrThrow({
      where: { id: listing.id },
      include: { owner: true },
    });
    expect(saved).toMatchObject({
      description: 'Click here to book: casino-free grooming',
      status: 'published',
      spamReasons: null,
    });
    expect(saved.owner.email).toBe(TOM.email);
  });

  it('leaves a held listing held when an admin edits it', async () => {
    const tom = await signedInOwner(app, TOM);
    await createListing(tom, await fields({ description: 'Casino nights for cats' }));
    const listing = await prisma.listing.findFirstOrThrow();
    const ada = await adminAgent();
    await edit(ada, listing.id, await fields({ description: 'Cat nights' }));
    expect((await prisma.listing.findUniqueOrThrow({ where: { id: listing.id } })).status).toBe(
      'pending',
    );
  });

  it("deletes another owner's listing", async () => {
    const { listing } = await tomWithListing();
    const ada = await adminAgent();
    expect((await remove(ada, listing.id)).status).toBe(303);
    expect(await prisma.listing.count()).toBe(0);
  });
});
