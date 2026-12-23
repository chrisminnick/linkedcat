import type { PrismaClient, User } from '../generated/prisma/client.js';
import { normalizeEmail } from '../accounts/validation.js';
import { hashPassword, verifyPassword } from '../accounts/passwords.js';

let dummyHash: Promise<string> | undefined;

/**
 * Returns the owner for a correct email and password, otherwise null.
 * Unknown emails still pay for one hash check, so response time does not
 * reveal whether an account exists.
 */
export async function authenticate(
  prisma: PrismaClient,
  email: string,
  password: string,
): Promise<User | null> {
  const user = await prisma.user.findUnique({ where: { email: normalizeEmail(email) } });
  if (!user) {
    dummyHash ??= hashPassword('NotARealPassword1');
    await verifyPassword(await dummyHash, password);
    return null;
  }
  return (await verifyPassword(user.passwordHash, password)) ? user : null;
}
