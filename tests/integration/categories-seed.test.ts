import { execFileSync } from 'node:child_process';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { categoryTree, SEED_CATEGORIES, seedCategories } from '../../src/listings/categories.js';
import { createPrismaClient } from '../../src/db.js';
import { resetDatabase } from '../helpers/reset-db.js';

const prisma = createPrismaClient();

beforeEach(() => resetDatabase(prisma));
afterAll(() => prisma.$disconnect());

describe('A21: seeded categories', () => {
  it('creates the three top-level categories and their subcategories', async () => {
    await seedCategories(prisma);
    const tree = await categoryTree(prisma);
    expect(tree.map((c) => c.name)).toEqual(['Pet products', 'Pet questions', 'Pet services']);
    const byName = new Map(tree.map((c) => [c.name, c.children.map((s) => s.name)]));
    expect(byName.get('Pet services')).toEqual([
      'Adoption & rescue',
      'Grooming',
      'Pet sitting & boarding',
      'Training & behavior',
      'Veterinary care',
    ]);
    expect(byName.get('Pet products')).toEqual([
      'Food & treats',
      'Furniture & scratchers',
      'Health & supplements',
      'Litter & hygiene',
      'Toys & enrichment',
    ]);
    expect(byName.get('Pet questions')).toEqual([
      'Adoption & new cats',
      'Behavior',
      'Health',
      'Nutrition',
    ]);
    expect(await prisma.category.count()).toBe(3 + 14);
  });

  it('is safe to run more than once', async () => {
    await seedCategories(prisma);
    await seedCategories(prisma);
    expect(await prisma.category.count()).toBe(17);
  });

  it('keeps categories two levels deep', async () => {
    await seedCategories(prisma);
    const subs = await prisma.category.findMany({ where: { parentId: { not: null } } });
    const parents = new Set(subs.map((s) => s.parentId));
    for (const id of parents) {
      expect(
        (await prisma.category.findUniqueOrThrow({ where: { id: id ?? 0 } })).parentId,
      ).toBeNull();
    }
  });

  it('matches the seed list in the plan', () => {
    expect(Object.keys(SEED_CATEGORIES)).toEqual(['Pet services', 'Pet products', 'Pet questions']);
  });

  it('npm run db:seed loads the categories', () => {
    const out = execFileSync('npx', ['prisma', 'db', 'seed'], { encoding: 'utf8' });
    expect(out).toContain('Seed complete: 3 top-level categories, 14 subcategories.');
  });
});
