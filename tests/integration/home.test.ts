import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { createPrismaClient } from '../../src/db.js';
import { seedCategories } from '../../src/listings/categories.js';
import {
  idOf,
  MIA,
  pendingRequest,
  requestConnection,
  signedInOwner,
} from '../helpers/connections.js';
import { submitForm } from '../helpers/http.js';
import { categoryId } from '../helpers/listings.js';
import { TOM } from '../helpers/owners.js';
import { resetDatabase } from '../helpers/reset-db.js';

const prisma = createPrismaClient();
const app = createApp({ prisma });

beforeEach(async () => {
  await resetDatabase(prisma);
  await seedCategories(prisma);
});
afterAll(() => prisma.$disconnect());

describe('home page', () => {
  it('greets the owner by first name', async () => {
    const tom = await signedInOwner(app, { ...TOM, displayName: 'Tom Purrington' });
    expect((await tom.get('/')).text).toMatch(/<h1[^>]*>\s*Hello, Tom\.\s*<\/h1>/);
  });

  it('answers a connection request without leaving the page', async () => {
    const tom = await signedInOwner(app, TOM);
    const mia = await signedInOwner(app, MIA);
    const [tomId, miaId] = [await idOf(prisma, TOM), await idOf(prisma, MIA)];
    await requestConnection(tom, miaId);
    const request = await pendingRequest(prisma, tomId, miaId);

    const home = await mia.get('/');
    expect(home.text).toContain('aria-label="Accept Tom"');
    expect(home.text).toContain('aria-label="Decline Tom"');
    const res = await submitForm(mia, '/', `/connections/requests/${request?.id}/approve`, {
      returnTo: '/',
    });
    expect(res.headers.location).toBe('/');
    const after = await mia.get('/');
    expect(after.text).toContain('You are now connected with Tom.');
    expect(after.text).not.toContain('aria-label="Accept Tom"');
  });

  it('links to each top-level category', async () => {
    const tom = await signedInOwner(app, TOM);
    const { text } = await tom.get('/');
    for (const name of ['Pet services', 'Pet products', 'Pet questions']) {
      expect(text).toContain(`href="/listings?category=${await categoryId(prisma, name)}"`);
    }
  });

  it('shows the newest published listing, never one held for review', async () => {
    const tom = await signedInOwner(app, TOM);
    const listing = {
      ownerId: await idOf(prisma, TOM),
      categoryId: await categoryId(prisma, 'Pet services'),
      description: 'Friendly.',
    };
    await prisma.listing.create({ data: { ...listing, name: 'Older sitter' } });
    await prisma.listing.create({
      data: { ...listing, name: 'Local cat sitter', state: 'OR', city: 'Astoria' },
    });
    await prisma.listing.create({ data: { ...listing, name: 'Held sitter', status: 'pending' } });
    const { text } = await tom.get('/');
    expect(text).toContain('Local cat sitter');
    expect(text).toContain('Astoria, OR');
    expect(text).not.toContain('Older sitter');
    expect(text).not.toContain('Held sitter');
  });
});
