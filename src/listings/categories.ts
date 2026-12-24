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

export const CATEGORY_NAME_MAX_LENGTH = 60;

export type CategoryChange =
  | { ok: true; name: string }
  | { ok: false; reason: 'not-found' }
  | { ok: false; reason: 'invalid'; error: string };

function validName(raw: string): { ok: true; name: string } | { ok: false; error: string } {
  const name = raw.trim().replace(/\s+/g, ' ');
  if (!name) return { ok: false, error: 'Enter a category name.' };
  if (name.length > CATEGORY_NAME_MAX_LENGTH) {
    return {
      ok: false,
      error: `Category names must be ${CATEGORY_NAME_MAX_LENGTH} characters or fewer.`,
    };
  }
  return { ok: true, name };
}

/** Names are unique among siblings, ignoring case (the unique index allows repeated NULL parents). */
async function siblingNamed(
  prisma: PrismaClient,
  parentId: number | null,
  name: string,
  exceptId?: number,
): Promise<boolean> {
  const siblings = await prisma.category.findMany({
    where: { parentId, ...(exceptId ? { id: { not: exceptId } } : {}) },
    select: { name: true },
  });
  return siblings.some((s) => s.name.toLowerCase() === name.toLowerCase());
}

const duplicate = (name: string) => `There is already a category named “${name}” here.`;

/** Adds a top-level category, or a subcategory of a top-level one (D6, N7). */
export async function addCategory(
  prisma: PrismaClient,
  rawName: string,
  parentId: number | null,
): Promise<CategoryChange> {
  if (parentId !== null) {
    const parent = await prisma.category.findUnique({ where: { id: parentId } });
    if (!parent) return { ok: false, reason: 'not-found' };
    if (parent.parentId !== null) {
      return {
        ok: false,
        reason: 'invalid',
        error: 'Subcategories can only be added to a top-level category.',
      };
    }
  }
  const valid = validName(rawName);
  if (!valid.ok) return { ok: false, reason: 'invalid', error: valid.error };
  if (await siblingNamed(prisma, parentId, valid.name)) {
    return { ok: false, reason: 'invalid', error: duplicate(valid.name) };
  }
  await prisma.category.create({ data: { name: valid.name, parentId } });
  return { ok: true, name: valid.name };
}

export async function renameCategory(
  prisma: PrismaClient,
  id: number,
  rawName: string,
): Promise<CategoryChange> {
  const category = await prisma.category.findUnique({ where: { id } });
  if (!category) return { ok: false, reason: 'not-found' };
  const valid = validName(rawName);
  if (!valid.ok) return { ok: false, reason: 'invalid', error: valid.error };
  if (await siblingNamed(prisma, category.parentId, valid.name, id)) {
    return { ok: false, reason: 'invalid', error: duplicate(valid.name) };
  }
  await prisma.category.update({ where: { id }, data: { name: valid.name } });
  return { ok: true, name: valid.name };
}

/** Decision N9: only empty categories can be deleted. */
export async function deleteCategory(prisma: PrismaClient, id: number): Promise<CategoryChange> {
  const category = await prisma.category.findUnique({
    where: { id },
    include: { _count: { select: { children: true, listings: true } } },
  });
  if (!category) return { ok: false, reason: 'not-found' };
  if (category._count.children > 0) {
    return {
      ok: false,
      reason: 'invalid',
      error: `“${category.name}” still has subcategories. Delete or move them before deleting it.`,
    };
  }
  if (category._count.listings > 0) {
    return {
      ok: false,
      reason: 'invalid',
      error: `“${category.name}” still has listings. Move or delete them before deleting it.`,
    };
  }
  // A second click may already have deleted it.
  const { count } = await prisma.category.deleteMany({ where: { id } });
  return count > 0 ? { ok: true, name: category.name } : { ok: false, reason: 'not-found' };
}
