import type { PrismaClient } from '../generated/prisma/client.js';
import {
  validateCatName,
  validateProfile,
  type ProfileErrors,
  type ProfileInput,
} from './validation.js';

export const MAX_CATS = 20;

export async function updateProfile(
  prisma: PrismaClient,
  userId: number,
  input: ProfileInput,
): Promise<{ ok: true } | { ok: false; errors: ProfileErrors }> {
  const result = validateProfile(input);
  if (!result.ok) return result;
  await prisma.user.update({ where: { id: userId }, data: result.value });
  return { ok: true };
}

export async function addCat(
  prisma: PrismaClient,
  ownerId: number,
  rawName: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const result = validateCatName(rawName);
  if (!result.ok) return result;
  const name = result.value;
  const cats = await prisma.cat.findMany({ where: { ownerId }, select: { name: true } });
  if (cats.some((c) => c.name.toLowerCase() === name.toLowerCase())) {
    return { ok: false, error: `You already have a cat named ${name}.` };
  }
  if (cats.length >= MAX_CATS) return { ok: false, error: `You can list up to ${MAX_CATS} cats.` };
  await prisma.cat.create({ data: { ownerId, name } });
  return { ok: true };
}

/** Removes a cat only if it belongs to the owner; returns false otherwise. */
export async function removeCat(prisma: PrismaClient, ownerId: number, catId: number) {
  const { count } = await prisma.cat.deleteMany({ where: { id: catId, ownerId } });
  return count > 0;
}

export function catsOf(prisma: PrismaClient, ownerId: number) {
  return prisma.cat.findMany({
    where: { ownerId },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  });
}
