import { spawnSync } from 'node:child_process';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { resetPassword } from '../../src/accounts/password-reset.js';
import { passwordErrors } from '../../src/accounts/validation.js';
import { createApp } from '../../src/app.js';
import { createPrismaClient } from '../../src/db.js';
import { MIA, signedInAgain, signedInOwner } from '../helpers/connections.js';
import { TOM } from '../helpers/owners.js';
import { resetDatabase } from '../helpers/reset-db.js';

const prisma = createPrismaClient();
const app = createApp({ prisma });
const NEW_PASSWORD = 'Sunbeam42';

beforeEach(() => resetDatabase(prisma));
afterAll(() => prisma.$disconnect());

type Agent = Awaited<ReturnType<typeof signedInOwner>>;
const isSignedIn = async (agent: Agent) => (await agent.get('/')).status === 200;

describe('resetPassword', () => {
  it('changes the password', async () => {
    await signedInOwner(app, TOM);
    const result = await resetPassword(prisma, { email: TOM.email, password: NEW_PASSWORD });
    expect(result).toEqual({ ok: true, email: TOM.email });
    expect(await isSignedIn(await signedInAgain(app, TOM))).toBe(false);
    expect(await isSignedIn(await signedInAgain(app, { ...TOM, password: NEW_PASSWORD }))).toBe(
      true,
    );
  });

  it('signs that owner out everywhere, and nobody else', async () => {
    const laptop = await signedInOwner(app, TOM);
    const phone = await signedInAgain(app, TOM);
    const mia = await signedInOwner(app, MIA);
    for (const agent of [laptop, phone, mia]) expect(await isSignedIn(agent)).toBe(true);

    await resetPassword(prisma, { email: TOM.email, password: NEW_PASSWORD });
    expect(await isSignedIn(laptop)).toBe(false);
    expect(await isSignedIn(phone)).toBe(false);
    expect(await isSignedIn(mia)).toBe(true);
  });

  it('finds the account whatever the email case', async () => {
    await signedInOwner(app, TOM);
    const result = await resetPassword(prisma, {
      email: ' TOM@Example.com ',
      password: NEW_PASSWORD,
    });
    expect(result.ok).toBe(true);
  });

  it('applies the password rule', async () => {
    const tom = await signedInOwner(app, TOM);
    const before = await prisma.user.findUniqueOrThrow({ where: { email: TOM.email } });
    const result = await resetPassword(prisma, { email: TOM.email, password: 'weak' });
    expect(result).toEqual({ ok: false, errors: passwordErrors('weak') });
    const after = await prisma.user.findUniqueOrThrow({ where: { email: TOM.email } });
    expect(after.passwordHash).toBe(before.passwordHash);
    expect(await isSignedIn(tom)).toBe(true);
  });

  it('reports an unknown email', async () => {
    expect(
      await resetPassword(prisma, { email: 'nobody@example.com', password: NEW_PASSWORD }),
    ).toEqual({ ok: false, errors: ['No account uses nobody@example.com.'] });
  });
});

describe('the password:reset command', () => {
  const run = (password: string) =>
    spawnSync('npx', ['tsx', 'scripts/password-reset.ts', '--email', TOM.email], {
      env: { ...process.env, NEW_PASSWORD: password },
      encoding: 'utf8',
    });

  it('works from the command line', async () => {
    await signedInOwner(app, TOM);
    const { status, stdout } = run(NEW_PASSWORD);
    expect(status).toBe(0);
    expect(stdout).toContain('Password reset for tom@example.com.');
    expect(stdout).toContain('Using the database at localhost.');
    expect(await isSignedIn(await signedInAgain(app, { ...TOM, password: NEW_PASSWORD }))).toBe(
      true,
    );
  });

  it('exits 1 and explains when NEW_PASSWORD is missing', async () => {
    await signedInOwner(app, TOM);
    const { status, stderr } = run('');
    expect(status).toBe(1);
    expect(stderr).toContain('Enter a password.');
  });
});
