import { createHash, timingSafeEqual } from 'node:crypto';

const digest = (text: string) => createHash('sha256').update(text).digest();

/** Explains what is wrong with an invite code, or null if sign-up may go ahead. */
export function inviteCodeError(expected: string | null, given: string): string | null {
  if (expected === null) return null;
  const code = given.trim();
  if (!code) return 'Enter the invite code you were given.';
  if (!timingSafeEqual(digest(code), digest(expected))) {
    return 'That invite code is not right. Check it and try again.';
  }
  return null;
}
