import type { PrismaClient } from '../generated/prisma/client.js';
import { hashPassword } from './passwords.js';
import { normalizeEmail, passwordErrors } from './validation.js';

export type PasswordResetResult = { ok: true; email: string } | { ok: false; errors: string[] };

/** Sets a new password for an owner and signs them out everywhere. */
export async function resetPassword(
  prisma: PrismaClient,
  input: { email: string; password: string },
): Promise<PasswordResetResult> {
  const errors = passwordErrors(input.password);
  if (errors.length > 0) return { ok: false, errors };
  const email = normalizeEmail(input.email);
  if (!email) return { ok: false, errors: ['Enter an email address.'] };
  const user = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (!user) return { ok: false, errors: [`No account uses ${email}.`] };

  const passwordHash = await hashPassword(input.password);
  await prisma.$transaction([
    prisma.user.update({ where: { id: user.id }, data: { passwordHash } }),
    prisma.session.deleteMany({ where: { userId: user.id } }),
  ]);
  return { ok: true, email };
}
