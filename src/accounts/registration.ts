import { Prisma, type PrismaClient, type User } from '../generated/prisma/client.js';
import { hashPassword } from './passwords.js';
import {
  normalizeEmail,
  validateRegistration,
  type FieldErrors,
  type RegistrationInput,
} from './validation.js';

export const DUPLICATE_EMAIL_MESSAGE = 'An account with this email already exists.';

export type RegistrationResult = { ok: true; user: User } | { ok: false; errors: FieldErrors };

export async function registerOwner(
  prisma: PrismaClient,
  input: RegistrationInput,
): Promise<RegistrationResult> {
  const validation = validateRegistration(input);

  // Check for a duplicate whenever the email itself is valid, so the owner
  // sees every problem at once rather than one after another.
  const errors: FieldErrors = validation.ok ? {} : { ...validation.errors };
  if (!errors.email) {
    const email = normalizeEmail(input.email);
    if (await prisma.user.findUnique({ where: { email } })) {
      errors.email = [DUPLICATE_EMAIL_MESSAGE];
    }
  }
  if (!validation.ok || Object.keys(errors).length > 0) return { ok: false, errors };
  const { email, password, displayName } = validation.value;

  try {
    const passwordHash = await hashPassword(password);
    const user = await prisma.user.create({ data: { email, passwordHash, displayName } });
    return { ok: true, user };
  } catch (err) {
    // A concurrent sign-up with the same email can pass the check above.
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      return { ok: false, errors: { email: [DUPLICATE_EMAIL_MESSAGE] } };
    }
    throw err;
  }
}
