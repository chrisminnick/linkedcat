import type { PrismaClient, User } from '../generated/prisma/client.js';
import { hashPassword } from './passwords.js';
import { ROLE_ADMIN } from './roles.js';
import {
  normalizeEmail,
  validateRegistration,
  type FieldErrors,
  type RegistrationInput,
} from './validation.js';

export type CreateAdminResult =
  | { ok: true; outcome: 'created' | 'promoted' | 'already-admin'; user: User }
  | { ok: false; errors: FieldErrors };

/**
 * Decision D8: makes the first admin from the command line. Creates a new admin
 * account, or promotes an existing account (its password is left unchanged).
 */
export async function createAdmin(
  prisma: PrismaClient,
  input: RegistrationInput,
): Promise<CreateAdminResult> {
  const existing = await prisma.user.findUnique({ where: { email: normalizeEmail(input.email) } });
  if (existing?.role === ROLE_ADMIN) return { ok: true, outcome: 'already-admin', user: existing };
  if (existing) {
    const user = await prisma.user.update({
      where: { id: existing.id },
      data: { role: ROLE_ADMIN },
    });
    return { ok: true, outcome: 'promoted', user };
  }

  const validation = validateRegistration(input);
  if (!validation.ok) return validation;
  const { email, password, displayName } = validation.value;
  const user = await prisma.user.create({
    data: { email, displayName, role: ROLE_ADMIN, passwordHash: await hashPassword(password) },
  });
  return { ok: true, outcome: 'created', user };
}

export type PromoteResult = 'promoted' | 'already-admin' | 'not-found';

export async function promoteToAdmin(prisma: PrismaClient, userId: number): Promise<PromoteResult> {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) return 'not-found';
  if (user.role === ROLE_ADMIN) return 'already-admin';
  await prisma.user.update({ where: { id: userId }, data: { role: ROLE_ADMIN } });
  return 'promoted';
}
