import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createPrismaClient } from '../../src/db.js';
import { deleteCategory } from '../../src/listings/categories.js';
import { deleteListing } from '../../src/listings/listings.js';
import { deleteUpdate } from '../../src/updates/updates.js';
import { resetDatabase } from '../helpers/reset-db.js';

const prisma = createPrismaClient();
beforeEach(() => resetDatabase(prisma));
afterAll(() => prisma.$disconnect());

/** Runs a delete twice at once, as a double-click does, several times over. */
async function expectOneDelete(
  create: () => Promise<{ id: number }>,
  remove: (id: number) => Promise<{ ok: boolean }>,
) {
  for (let round = 0; round < 20; round++) {
    const { id } = await create();
    const results = await Promise.all([remove(id), remove(id)]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.filter((r) => !r.ok)).toEqual([{ ok: false, reason: 'not-found' }]);
  }
}

describe('double-clicking Delete', () => {
  const owner = () =>
    prisma.user.create({ data: { email: 'a@example.com', passwordHash: 'x', displayName: 'A' } });

  it('deletes an update once, without an error', async () => {
    const { id: authorId } = await owner();
    await expectOneDelete(
      () => prisma.update.create({ data: { authorId, text: 'Hi' } }),
      (id) => deleteUpdate(prisma, id, authorId),
    );
  });

  it('deletes a listing once, without an error', async () => {
    const actor = await owner();
    const { id: categoryId } = await prisma.category.create({ data: { name: 'Toys' } });
    await expectOneDelete(
      () =>
        prisma.listing.create({
          data: { ownerId: actor.id, categoryId, name: 'Ball', description: 'Round.' },
        }),
      (id) => deleteListing(prisma, id, actor),
    );
  });

  it('deletes a category once, without an error', async () => {
    await expectOneDelete(
      () => prisma.category.create({ data: { name: 'Toys' } }),
      (id) => deleteCategory(prisma, id),
    );
  });
});
