import type { PrismaClient } from '../generated/prisma/client.js';

/** Seed categories from plan section 6 (D6). Admins can add more (T20). */
export const SEED_CATEGORIES: Record<string, string[]> = {
  'Pet services': [
    'Veterinary care',
    'Grooming',
    'Pet sitting & boarding',
    'Training & behavior',
    'Adoption & rescue',
  ],
  'Pet products': [
    'Food & treats',
    'Toys & enrichment',
    'Litter & hygiene',
    'Furniture & scratchers',
    'Health & supplements',
  ],
  'Pet questions': ['Health', 'Behavior', 'Nutrition', 'Adoption & new cats'],
};

async function ensureCategory(prisma: PrismaClient, name: string, parentId: number | null) {
  const existing = await prisma.category.findFirst({ where: { name, parentId } });
  return existing ?? prisma.category.create({ data: { name, parentId } });
}

/** Creates any missing seed categories. Safe to run more than once. */
export async function seedCategories(prisma: PrismaClient) {
  let subcategories = 0;
  for (const [top, subs] of Object.entries(SEED_CATEGORIES)) {
    const parent = await ensureCategory(prisma, top, null);
    for (const sub of subs) {
      await ensureCategory(prisma, sub, parent.id);
      subcategories += 1;
    }
  }
  return { topLevel: Object.keys(SEED_CATEGORIES).length, subcategories };
}

export interface CategoryNode {
  id: number;
  name: string;
  children: { id: number; name: string }[];
}

const byName = (a: { name: string }, b: { name: string }) =>
  a.name.localeCompare(b.name, 'en', { sensitivity: 'base' });

/** Top-level categories with their subcategories, both sorted by name. */
export async function categoryTree(prisma: PrismaClient): Promise<CategoryNode[]> {
  const all = await prisma.category.findMany({ select: { id: true, name: true, parentId: true } });
  return all
    .filter((c) => c.parentId === null)
    .sort(byName)
    .map((top) => ({
      id: top.id,
      name: top.name,
      children: all
        .filter((c) => c.parentId === top.id)
        .sort(byName)
        .map(({ id, name }) => ({ id, name })),
    }));
}
