import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { createPrismaClient } from '../../src/db.js';
import { seedCategories } from '../../src/listings/categories.js';
import { signedInOwner } from '../helpers/connections.js';
import { submitForm } from '../helpers/http.js';
import { createListing } from '../helpers/listings.js';
import { TOM } from '../helpers/owners.js';
import { resetDatabase } from '../helpers/reset-db.js';

const prisma = createPrismaClient();
const app = createApp({ prisma });
let tom: Awaited<ReturnType<typeof signedInOwner>>;

beforeAll(async () => {
  await resetDatabase(prisma);
  await seedCategories(prisma);
  tom = await signedInOwner(app, TOM);
});
afterAll(() => prisma.$disconnect());

const REFUSED = 'That contains a character we cannot accept. Remove it and try again.';

describe('ids and pages too large for the database', () => {
  it.each(['/owners/2147483648', '/listings/2147483648'])('%s is not found', async (path) => {
    expect((await tom.get(path)).status).toBe(404);
  });

  it.each([
    '/?page=2147483647',
    '/listings?page=2147483647',
    '/owners/search?q=a&page=2147483647',
    '/directory/TX/Austin?page=2147483647',
  ])('%s is handled like any page past the end', async (path) => {
    const expected = (await tom.get(path.replace('2147483647', '500'))).status;
    expect(expected).not.toBe(500);
    expect((await tom.get(path)).status).toBe(expected);
  });

  it('treats an oversized category filter as unknown', async () => {
    const unknown = await tom.get('/listings?category=999999');
    const oversized = await tom.get('/listings?category=2147483648');
    expect(oversized.status).toBe(unknown.status);
    expect(oversized.status).not.toBe(500);
  });

  it('rejects an oversized category on the listing form', async () => {
    const res = await createListing(tom, {
      name: 'Toy',
      description: 'A toy.',
      categoryId: '2147483648',
    });
    expect(res.status).toBe(400);
    expect(res.text).toContain('Choose a category from the list.');
  });
});

describe('NUL characters, which Postgres cannot store', () => {
  it.each(['/owners/search?q=a%00b', '/directory/TX/a%00b'])('%s is refused', async (path) => {
    const res = await tom.get(path);
    expect(res.status).toBe(400);
    expect(res.text).toContain(REFUSED);
  });

  it('refuses one in a form field and stores nothing', async () => {
    const res = await submitForm(tom, '/', '/updates', { text: 'a\0b' });
    expect(res.status).toBe(400);
    expect(res.text).toContain(REFUSED);
    expect(await prisma.update.count()).toBe(0);
  });
});
